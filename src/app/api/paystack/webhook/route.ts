import { Types, type HydratedDocument } from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getBillingProduct,
  getPaystackPlanCode,
  isBillingProductKey,
  SUBSCRIPTION_PRODUCT_KEYS,
  type BillingProductKey,
} from "@/lib/billing-catalog";
import {
  activateLifetimePurchase,
  activatePersonalSubscription,
  activateTeamSubscription,
  grantScanPack,
  updateBillingOrder,
} from "@/lib/billing-entitlements";
import { stopRenewalAfterLifetime } from "@/lib/billing-cancellation";
import { isProviderTransactionAlreadyProcessed } from "@/lib/billing-event-guards";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import { getPaystackProductAmount, paystackSignatureIsValid } from "@/lib/paystack";
import BillingOrder, { type BillingOrderRecord } from "@/models/BillingOrder";
import PaystackEvent from "@/models/PaystackEvent";
import PaymentIntent from "@/models/PaymentIntent";
import Team from "@/models/Team";
import User from "@/models/User";

export const runtime = "nodejs";

const WebhookSchema = z.object({
  event: z.string().trim().min(1).max(100),
  data: z.record(z.string(), z.unknown()),
}).passthrough();
const EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const PAYMENT_INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function nestedString(record: Record<string, unknown>, key: string): string | null {
  return stringValue(record[key]);
}

function nestedRecord(record: Record<string, unknown>, key: string): Record<string, unknown> {
  return asRecord(record[key]);
}

function metadataObject(data: Record<string, unknown>): Record<string, unknown> {
  return asRecord(data.metadata);
}

function customerEmail(data: Record<string, unknown>): string | null {
  return nestedString(nestedRecord(data, "customer"), "email")?.toLowerCase() ?? null;
}

function customerCode(data: Record<string, unknown>): string | null {
  return nestedString(nestedRecord(data, "customer"), "customer_code");
}

function subscriptionData(data: Record<string, unknown>): Record<string, unknown> {
  return nestedRecord(data, "subscription");
}

function subscriptionCode(data: Record<string, unknown>): string | null {
  return nestedString(data, "subscription_code") ?? nestedString(subscriptionData(data), "subscription_code");
}

function planCode(data: Record<string, unknown>): string | null {
  const direct = nestedRecord(data, "plan");
  const nestedPlan = nestedRecord(subscriptionData(data), "plan");
  return nestedString(direct, "plan_code") ?? nestedString(nestedPlan, "plan_code") ?? nestedString(data, "plan_code");
}

function emailToken(data: Record<string, unknown>): string | null {
  return nestedString(data, "email_token") ?? nestedString(subscriptionData(data), "email_token");
}

function productFromPlanCode(code: string | null): BillingProductKey | null {
  if (!code) return null;
  return SUBSCRIPTION_PRODUCT_KEYS.find((key) => getPaystackPlanCode(key) === code) ?? null;
}

function productFromMetadata(metadata: Record<string, unknown>): BillingProductKey | null {
  return isBillingProductKey(metadata.productKey) ? metadata.productKey : null;
}

function eventReference(data: Record<string, unknown>): string | null {
  const numericId = typeof data.id === "number" && Number.isFinite(data.id) ? String(data.id) : null;
  return nestedString(data, "reference") ?? subscriptionCode(data) ?? nestedString(data, "id") ?? numericId;
}

function parseDate(value: unknown): Date | null {
  const raw = stringValue(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function paidAt(data: Record<string, unknown>): Date {
  return parseDate(data.paid_at) ?? new Date();
}

function nextPaymentDate(data: Record<string, unknown>): Date | null {
  const subscription = subscriptionData(data);
  return parseDate(subscription.next_payment_date) ?? parseDate(data.next_payment_date);
}

function nextPaystackEmailToken(data: Record<string, unknown>): string | null {
  return emailToken(data);
}

async function findOrder(metadata: Record<string, unknown>): Promise<HydratedDocument<BillingOrderRecord> | null> {
  const orderId = stringValue(metadata.orderId);
  return orderId ? BillingOrder.findOne({ orderId, provider: "paystack" }).exec() : null;
}

async function findUserForEvent(data: Record<string, unknown>, metadata: Record<string, unknown>, orderId?: string | null) {
  const metadataUserId = stringValue(metadata.userId);
  if (metadataUserId && Types.ObjectId.isValid(metadataUserId)) {
    const found = await User.findById(metadataUserId).exec();
    if (found) return found;
  }
  if (orderId) {
    const order = await BillingOrder.findOne({ orderId, provider: "paystack" }).exec();
    if (order) {
      const found = await User.findById(order.userId).exec();
      if (found) return found;
    }
  }
  const subscription = subscriptionCode(data);
  if (subscription) {
    const found = await User.findOne({ paystackSubscriptionCode: subscription }).exec();
    if (found) return found;
  }
  const code = customerCode(data);
  if (code) {
    const found = await User.findOne({ paystackCustomerCode: code }).exec();
    if (found) return found;
  }
  const email = customerEmail(data);
  return email ? User.findOne({ email }).exec() : null;
}

async function findTeamForEvent(data: Record<string, unknown>, metadata: Record<string, unknown>, orderId?: string | null) {
  if (orderId) {
    const order = await BillingOrder.findOne({ orderId, provider: "paystack" }).exec();
    if (order?.teamId) {
      const found = await Team.findById(order.teamId).exec();
      if (found) return found;
    }
    const found = await Team.findOne({ billingOrderId: orderId }).exec();
    if (found) return found;
  }
  const subscription = subscriptionCode(data);
  if (subscription) {
    const found = await Team.findOne({ paystackSubscriptionCode: subscription }).exec();
    if (found) return found;
  }
  const code = customerCode(data);
  return code ? Team.findOne({ paystackCustomerCode: code }).exec() : null;
}

async function recordGuestScan(data: Record<string, unknown>, metadata: Record<string, unknown>): Promise<void> {
  const reference = nestedString(data, "reference");
  const email = customerEmail(data);
  const amount = getPaystackProductAmount("guest_scan");
  if (!reference || !email || Number(data.amount) !== amount || stringValue(data.currency) !== "NGN") return;
  const rawUserId = stringValue(metadata.userId);
  const userId = rawUserId && Types.ObjectId.isValid(rawUserId) ? new Types.ObjectId(rawUserId) : null;
  await connectToDatabase();
  let intent = await PaymentIntent.findOne({ reference }).exec();
  if (!intent) {
    try {
      intent = await PaymentIntent.create({
        reference,
        email,
        productKey: "guest_scan",
        provider: "paystack",
        amount,
        currency: "NGN",
        status: "paid",
        userId,
        expiresAt: new Date(Date.now() + PAYMENT_INTENT_TTL_MS),
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      intent = await PaymentIntent.findOne({ reference }).exec();
    }
  }
  if (!intent || intent.provider !== "paystack" || intent.expiresAt.getTime() <= Date.now()) return;
  if (intent.userId && userId && String(intent.userId) !== String(userId)) return;
  if (intent.email.toLowerCase() !== email) return;
  if (intent.status === "pending") {
    await PaymentIntent.updateOne({ _id: intent._id, status: "pending", provider: "paystack" }, { $set: { status: "paid" } }).exec();
  }
}

async function chargeMatchesProduct(data: Record<string, unknown>, key: BillingProductKey): Promise<boolean> {
  const product = getBillingProduct(key);
  return Number(data.amount) === product.ngnKobo && stringValue(data.currency) === "NGN";
}

async function processOrderCharge(input: {
  data: Record<string, unknown>;
  productKey: BillingProductKey;
  order: HydratedDocument<BillingOrderRecord>;
}): Promise<void> {
  const { data, productKey, order } = input;
  const reference = nestedString(data, "reference");
  if (!reference || !await chargeMatchesProduct(data, productKey)) return;
  if (order.provider !== "paystack" || order.productKey !== productKey) return;
  if (isProviderTransactionAlreadyProcessed(order.lastProcessedProviderTransactionId, reference)) return;

  const product = getBillingProduct(productKey);
  const paid = paidAt(data);
  const subCode = subscriptionCode(data);
  const customer = customerCode(data);
  const token = nextPaystackEmailToken(data);
  const currentPlanCode = planCode(data) ?? order.paystackPlanCode ?? null;
  const currentPlanProduct = productFromPlanCode(currentPlanCode);
  if ((product.kind === "subscription" || product.kind === "team_subscription") && currentPlanProduct && currentPlanProduct !== productKey) return;

  const firstPayment = order.status === "pending";
  // The signed event's server-created orderId, plan/price amount, and product match are the
  // authoritative initial-payment linkage. Paystack should echo our reference, but accepting a
  // provider-generated replacement avoids losing a confirmed payment during a response race.
  if (!firstPayment && (product.kind !== "subscription" && product.kind !== "team_subscription")) return;
  if (!firstPayment && order.providerSubscriptionId && subCode && order.providerSubscriptionId !== subCode) return;

  if (product.kind === "subscription") {
    await activatePersonalSubscription({
      userId: order.userId,
      productKey,
      provider: "paystack",
      paidAt: paid,
      providerPeriodEnd: nextPaymentDate(data),
      providerTransactionId: reference,
      paystackCustomerCode: customer,
      paystackSubscriptionCode: subCode,
      paystackEmailToken: token,
      paystackPlanCode: currentPlanCode,
    });
  } else if (product.kind === "team_subscription") {
    await activateTeamSubscription({
      order,
      productKey,
      provider: "paystack",
      paidAt: paid,
      providerPeriodEnd: nextPaymentDate(data),
      providerTransactionId: reference,
      paystackCustomerCode: customer,
      paystackSubscriptionCode: subCode,
      paystackEmailToken: token,
      paystackPlanCode: currentPlanCode,
    });
  } else if (product.kind === "scan_pack") {
    if (!firstPayment) return;
    await grantScanPack({ order, productKey, paidAt: paid });
  } else if (product.kind === "lifetime") {
    if (!firstPayment) return;
    await activateLifetimePurchase({ order, provider: "paystack", paidAt: paid, providerTransactionId: reference });
    await stopRenewalAfterLifetime(order.userId);
  }

  await updateBillingOrder({
    order,
    transactionId: reference,
    paidAt: paid,
    settledCurrency: stringValue(data.currency),
    settledAmount: Number(data.amount),
    subscriptionId: subCode,
  });
}

async function processCharge(data: Record<string, unknown>): Promise<void> {
  const metadata = metadataObject(data);
  const order = await findOrder(metadata);
  const keyFromMetadata = productFromMetadata(metadata);
  const keyFromPlan = productFromPlanCode(planCode(data));
  const productKey = keyFromPlan ?? keyFromMetadata ?? order?.productKey ?? null;
  if (!productKey) return;

  const product = getBillingProduct(productKey);
  if (productKey === "guest_scan" && product.kind === "single_scan") {
    await recordGuestScan(data, metadata);
    return;
  }
  if (!order) return;
  await processOrderCharge({ data, productKey, order });
}

async function rememberSubscription(data: Record<string, unknown>): Promise<void> {
  const metadata = metadataObject(data);
  const order = await findOrder(metadata);
  const code = subscriptionCode(data);
  const customer = customerCode(data);
  const plan = planCode(data);
  const token = nextPaystackEmailToken(data);
  const orderId = stringValue(metadata.orderId);
  if (order && code) {
    await BillingOrder.updateOne(
      { _id: order._id },
      { $set: { providerSubscriptionId: code, ...(plan ? { paystackPlanCode: plan } : {}) } },
    ).exec();
  }
  const productKey = order?.productKey ?? productFromPlanCode(plan);
  if (productKey && getBillingProduct(productKey).kind === "team_subscription") {
    const team = await findTeamForEvent(data, metadata, orderId);
    if (team) {
      const update: Record<string, unknown> = {};
      if (code) update.paystackSubscriptionCode = code;
      if (customer) update.paystackCustomerCode = customer;
      if (plan) update.paystackPlanCode = plan;
      if (token) update.paystackSubscriptionEmailToken = token;
      if (Object.keys(update).length) await Team.updateOne({ _id: team._id }, { $set: update }).exec();
    }
    return;
  }
  const user = await findUserForEvent(data, metadata, orderId);
  if (!user) return;
  const update: Record<string, unknown> = {};
  if (code) update.paystackSubscriptionCode = code;
  if (customer) update.paystackCustomerCode = customer;
  if (plan) update.paystackPlanCode = plan;
  if (token) update.paystackSubscriptionEmailToken = token;
  if (Object.keys(update).length) await User.updateOne({ _id: user._id }, { $set: update }).exec();
}

async function noteSubscriptionEnd(event: string, data: Record<string, unknown>): Promise<void> {
  const metadata = metadataObject(data);
  const orderId = stringValue(metadata.orderId);
  const user = await findUserForEvent(data, metadata, orderId);
  const team = await findTeamForEvent(data, metadata, orderId);
  const nextDate = nextPaymentDate(data);
  const canceled = event === "subscription.disable";
  const renewalStatus = canceled ? "canceled" : "canceling";
  const now = new Date();

  if (user) {
    const accessEndsAt = nextDate && nextDate.getTime() > now.getTime()
      ? nextDate
      : user.planExpiresAt && user.planExpiresAt.getTime() > now.getTime()
        ? user.planExpiresAt
        : now;
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          billingRenewalStatus: renewalStatus,
          cancelAtPeriodEnd: !canceled,
          ...(user.plan !== "lifetime" ? { planExpiresAt: accessEndsAt } : {}),
        },
      },
    ).exec();
  }
  if (team) {
    const accessEndsAt = nextDate && nextDate.getTime() > now.getTime()
      ? nextDate
      : team.planExpiresAt.getTime() > now.getTime()
        ? team.planExpiresAt
        : now;
    await Team.updateOne(
      { _id: team._id },
      {
        $set: {
          billingRenewalStatus: renewalStatus,
          cancelAtPeriodEnd: !canceled,
          status: "canceling",
          planExpiresAt: accessEndsAt,
        },
      },
    ).exec();
  }
}

async function handleEvent(event: string, data: Record<string, unknown>): Promise<void> {
  if (event === "charge.success") {
    await processCharge(data);
    return;
  }
  if (event === "subscription.create") {
    await rememberSubscription(data);
    return;
  }
  if (event === "subscription.not_renew" || event === "subscription.disable") {
    await noteSubscriptionEnd(event, data);
  }
}

async function claimWebhookEvent(eventKey: string, eventName: string, reference: string | null): Promise<boolean> {
  const now = new Date();
  try {
    await PaystackEvent.create({
      eventKey,
      eventName,
      reference,
      status: "received",
      expiresAt: new Date(now.getTime() + EVENT_RETENTION_MS),
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  const claimed = await PaystackEvent.findOneAndUpdate(
    {
      eventKey,
      $or: [
        { status: { $in: ["received", "failed"] } },
        { status: "processing", leaseUntil: { $lte: now } },
      ],
    },
    { $set: { status: "processing", leaseUntil: new Date(now.getTime() + 60_000) } },
    { returnDocument: "after" },
  ).exec();
  return Boolean(claimed);
}

export async function POST(request: Request): Promise<NextResponse> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 1_000_000) {
    return errorResponse("Webhook request is too large.", 413, "WEBHOOK_TOO_LARGE");
  }
  if (!process.env.PAYSTACK_SECRET_KEY?.trim()) {
    return errorResponse("Paystack webhook verification is not configured.", 503, "PAYSTACK_NOT_CONFIGURED");
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse("Webhook body could not be read.", 400, "INVALID_WEBHOOK_BODY");
  }
  if (!paystackSignatureIsValid(rawBody, request.headers.get("x-paystack-signature"))) {
    return errorResponse("Webhook signature is invalid.", 401, "INVALID_WEBHOOK_SIGNATURE");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return errorResponse("Webhook body is not valid JSON.", 400, "INVALID_WEBHOOK_JSON");
  }
  const parsed = WebhookSchema.safeParse(payload);
  if (!parsed.success) return errorResponse("Webhook payload is invalid.", 400, "INVALID_WEBHOOK_PAYLOAD");
  const event = parsed.data.event;
  const data = parsed.data.data;
  const reference = eventReference(data);
  const eventKey = `${event}:${reference ?? "unreferenced"}`.slice(0, 220);

  try {
    await connectToDatabase();
    const claimed = await claimWebhookEvent(eventKey, event, reference);
    if (!claimed) {
      const existing = await PaystackEvent.findOne({ eventKey }).lean().exec();
      if (existing?.status === "processed") return successResponse({ received: true, duplicate: true });
      return errorResponse("Webhook event is already being processed. Paystack may retry shortly.", 503, "WEBHOOK_IN_PROGRESS");
    }
    try {
      await handleEvent(event, data);
      await PaystackEvent.updateOne(
        { eventKey },
        { $set: { status: "processed", processedAt: new Date() }, $unset: { leaseUntil: "" } },
      ).exec();
      return successResponse({ received: true });
    } catch (error) {
      await PaystackEvent.updateOne(
        { eventKey },
        { $set: { status: "failed" }, $unset: { leaseUntil: "" } },
      ).exec();
      console.error("[ContractClear AI] Paystack webhook processing failed:", error instanceof Error ? error.name : "unknown error");
      return errorResponse("Webhook could not be processed. Paystack can retry this event.", 500, "WEBHOOK_PROCESSING_FAILED");
    }
  } catch (error) {
    console.error("[ContractClear AI] Paystack webhook handling failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Webhook could not be processed. Paystack can retry this event.", 500, "WEBHOOK_PROCESSING_FAILED");
  }
}
