import { NextResponse } from "next/server";
import { z } from "zod";
import { BILLING_PRODUCTS, getBillingProduct, getPaddlePriceId, type BillingProductKey } from "@/lib/billing-catalog";
import {
  activateLifetimePurchase,
  activatePersonalSubscription,
  activateTeamSubscription,
  grantScanPack,
  updateBillingOrder,
} from "@/lib/billing-entitlements";
import { stopRenewalAfterLifetime } from "@/lib/billing-cancellation";
import { isInitialPaddleTransactionMatch, isProviderTransactionAlreadyProcessed } from "@/lib/billing-event-guards";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import { getPaddleClient, getPaddleWebhookSecret } from "@/lib/paddle";
import BillingOrder from "@/models/BillingOrder";
import PaddleEvent from "@/models/PaddleEvent";
import PaymentIntent from "@/models/PaymentIntent";
import Team from "@/models/Team";
import User from "@/models/User";

export const runtime = "nodejs";

const EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
interface PaddleWebhookEvent { eventId: string; eventType: string; data: object; }
const WebhookBodySchema = z.object({
  event_id: z.string().min(1).max(150),
  event_type: z.string().min(1).max(100),
  data: z.record(z.string(), z.unknown()),
}).passthrough();

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function dateValue(value: unknown): Date | null {
  const raw = text(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function metadata(data: Record<string, unknown>): Record<string, unknown> {
  return asRecord(data.customData ?? data.custom_data);
}

function paddleProductForPrice(priceId: string): BillingProductKey | null {
  return (Object.keys(BILLING_PRODUCTS) as BillingProductKey[]).find((key) => getPaddlePriceId(key) === priceId) ?? null;
}

function lineItem(data: Record<string, unknown>): { priceId: string; quantity: number } | null {
  const rawItems = data.items;
  if (!Array.isArray(rawItems) || rawItems.length !== 1) return null;
  const item = asRecord(rawItems[0]);
  const price = asRecord(item.price);
  const priceId = text(price.id) ?? text(item.priceId) ?? text(item.price_id);
  const quantity = typeof item.quantity === "number" ? item.quantity : Number(item.quantity);
  if (!priceId || !Number.isSafeInteger(quantity) || quantity !== 1) return null;
  return { priceId, quantity };
}

function settledTotals(data: Record<string, unknown>): { currency: string | null; amount: number | null } {
  const details = asRecord(data.details);
  const totals = asRecord(details.totals);
  const rawAmount = totals.total;
  const amount = typeof rawAmount === "number" ? rawAmount : typeof rawAmount === "string" ? Number(rawAmount) : Number.NaN;
  return {
    currency: text(data.currencyCode) ?? text(data.currency_code),
    amount: Number.isSafeInteger(amount) && amount >= 0 ? amount : null,
  };
}

function transactionPeriodEnd(data: Record<string, unknown>): Date | null {
  const period = asRecord(data.billingPeriod ?? data.billing_period ?? data.currentBillingPeriod);
  return dateValue(period.endsAt ?? period.ends_at);
}

function transactionId(data: Record<string, unknown>): string | null {
  return text(data.id);
}

function subscriptionId(data: Record<string, unknown>): string | null {
  return text(data.subscriptionId) ?? text(data.subscription_id);
}

function customerId(data: Record<string, unknown>): string | null {
  return text(data.customerId) ?? text(data.customer_id);
}

async function activatePaddleOrder(input: {
  orderId: string;
  transactionId: string;
  priceId: string;
  providerSubscriptionId: string | null;
  providerCustomerId: string | null;
  paidAt: Date;
  providerPeriodEnd: Date | null;
  settledCurrency: string | null;
  settledAmount: number | null;
}): Promise<void> {
  const order = await BillingOrder.findOne({ orderId: input.orderId, provider: "paddle" }).exec();
  if (!order) throw new Error("The Paddle transaction does not match a saved billing order.");
  if (order.expectedPriceId !== input.priceId) throw new Error("The Paddle price ID does not match the saved billing order.");
  if (isProviderTransactionAlreadyProcessed(order.lastProcessedProviderTransactionId, input.transactionId)) return;

  const productKey = order.productKey;
  const product = getBillingProduct(productKey);
  const initialTransaction = isInitialPaddleTransactionMatch({
    status: order.status,
    savedReference: order.providerReference,
    transactionId: input.transactionId,
  });
  const recurring = product.kind === "subscription" || product.kind === "team_subscription";
  const knownSubscription = Boolean(
    input.providerSubscriptionId &&
    (order.providerSubscriptionId === input.providerSubscriptionId ||
      await User.exists({ paddleSubscriptionId: input.providerSubscriptionId }) ||
      await Team.exists({ paddleSubscriptionId: input.providerSubscriptionId })),
  );

  if (order.status === "pending") {
    if (!initialTransaction) throw new Error("The initial Paddle transaction reference does not match the saved order.");
  } else if (!recurring || !knownSubscription) {
    // A completed one-time transaction must never be provisioned twice under a different event ID.
    if (order.lastProcessedProviderTransactionId === input.transactionId) return;
    throw new Error("The Paddle transaction is not an initial payment or a verified subscription renewal.");
  }

  if (!initialTransaction && !knownSubscription) {
    throw new Error("The Paddle renewal does not match a stored subscription.");
  }

  if (product.kind === "subscription") {
    await activatePersonalSubscription({
      userId: order.userId,
      productKey,
      provider: "paddle",
      paidAt: input.paidAt,
      providerPeriodEnd: input.providerPeriodEnd,
      providerTransactionId: input.transactionId,
      subscriptionId: input.providerSubscriptionId,
      customerId: input.providerCustomerId,
    });
  } else if (product.kind === "team_subscription") {
    await activateTeamSubscription({
      order,
      productKey,
      provider: "paddle",
      paidAt: input.paidAt,
      providerPeriodEnd: input.providerPeriodEnd,
      providerTransactionId: input.transactionId,
      subscriptionId: input.providerSubscriptionId,
      customerId: input.providerCustomerId,
    });
  } else if (product.kind === "scan_pack") {
    if (!initialTransaction) throw new Error("A scan-credit pack cannot be renewed as a subscription.");
    await grantScanPack({ order, productKey, paidAt: input.paidAt });
  } else if (product.kind === "lifetime") {
    if (!initialTransaction) throw new Error("A Lifetime purchase cannot be renewed.");
    const lifetime = await activateLifetimePurchase({ order, provider: "paddle", paidAt: input.paidAt, providerTransactionId: input.transactionId });
    const renewal = await stopRenewalAfterLifetime(lifetime.userId);
    if (renewal === "action_required") {
      console.error("[ContractClear AI] Paddle Lifetime purchase activated, but the existing Pro renewal requires manual cancellation.");
    }
  }

  await updateBillingOrder({
    order,
    transactionId: input.transactionId,
    paidAt: input.paidAt,
    settledCurrency: input.settledCurrency,
    settledAmount: input.settledAmount,
    subscriptionId: input.providerSubscriptionId,
  });
}

async function completeGuestScan(data: Record<string, unknown>, custom: Record<string, unknown>, input: {
  transactionId: string;
  priceId: string;
  paidAt: Date;
  settledCurrency: string | null;
  settledAmount: number | null;
}): Promise<void> {
  const rawIntentId = text(custom.paymentIntentId);
  if (!rawIntentId || !/^[a-f\d]{24}$/i.test(rawIntentId)) throw new Error("The Paddle guest scan does not contain a valid payment intent.");
  const intent = await PaymentIntent.findById(rawIntentId).exec();
  if (!intent || intent.provider !== "paddle" || intent.productKey !== "guest_scan") {
    throw new Error("The Paddle guest scan payment intent was not found.");
  }
  const initialTransaction = isInitialPaddleTransactionMatch({
    status: intent.status,
    savedReference: intent.reference,
    transactionId: input.transactionId,
  });
  if (intent.expectedPriceId !== input.priceId || !initialTransaction) {
    throw new Error("The Paddle guest scan payment does not match its expected checkout.");
  }
  const email = text(asRecord(data.customer).email)?.toLowerCase();
  if (email && email !== intent.email.toLowerCase()) throw new Error("Paddle customer email does not match the guest scan checkout.");
  await PaymentIntent.updateOne(
    { _id: intent._id, status: "pending", provider: "paddle", reference: intent.reference },
    {
      $set: {
        reference: input.transactionId,
        status: "paid",
        ...(input.settledCurrency ? { currency: input.settledCurrency.toUpperCase() } : {}),
        ...(input.settledAmount !== null ? { amount: input.settledAmount } : {}),
      },
    },
  ).exec();
}

async function handleTransactionCompleted(eventData: Record<string, unknown>): Promise<void> {
  const transaction = eventData;
  const txnId = transactionId(transaction);
  const item = lineItem(transaction);
  if (!txnId || !item || text(transaction.status)?.toLowerCase() !== "completed") {
    throw new Error("The Paddle completion event is missing a completed transaction or a single catalog item.");
  }
  const productKey = paddleProductForPrice(item.priceId);
  if (!productKey) throw new Error("The Paddle price ID is not part of the configured ContractClear AI catalog.");
  const custom = metadata(transaction);
  if (text(custom.productKey) && custom.productKey !== productKey) {
    throw new Error("The Paddle custom product key does not match its signed price ID.");
  }
  const totals = settledTotals(transaction);
  const paidAt = dateValue(transaction.billedAt ?? transaction.billed_at ?? transaction.updatedAt ?? transaction.updated_at) ?? new Date();
  const subscription = subscriptionId(transaction);
  const customer = customerId(transaction);

  if (productKey === "guest_scan") {
    await completeGuestScan(transaction, custom, {
      transactionId: txnId,
      priceId: item.priceId,
      paidAt,
      settledCurrency: totals.currency,
      settledAmount: totals.amount,
    });
    return;
  }

  const orderId = text(custom.orderId);
  if (orderId) {
    await activatePaddleOrder({
      orderId,
      transactionId: txnId,
      priceId: item.priceId,
      providerSubscriptionId: subscription,
      providerCustomerId: customer,
      paidAt,
      providerPeriodEnd: transactionPeriodEnd(transaction),
      settledCurrency: totals.currency,
      settledAmount: totals.amount,
    });
    return;
  }

  // Paddle's subscription renewal transaction may not carry custom_data on every event. Resolve
  // it using the signed subscription ID and the catalog price instead of trusting browser state.
  if (!subscription) throw new Error("The Paddle renewal is missing its subscription ID.");
  const user = await User.findOne({ paddleSubscriptionId: subscription }).exec();
  if (user && user.billingProductKey === productKey) {
    await activatePersonalSubscription({
      userId: user._id,
      productKey,
      provider: "paddle",
      paidAt,
      providerPeriodEnd: transactionPeriodEnd(transaction),
      providerTransactionId: txnId,
      subscriptionId: subscription,
      customerId: customer,
    });
    return;
  }
  const team = await Team.findOne({ paddleSubscriptionId: subscription }).exec();
  if (team && team.billingProductKey === productKey) {
    const order = await BillingOrder.findOne({ orderId: team.billingOrderId }).exec();
    if (!order) throw new Error("The Paddle team subscription order could not be resolved.");
    await activateTeamSubscription({
      order,
      productKey,
      provider: "paddle",
      paidAt,
      providerPeriodEnd: transactionPeriodEnd(transaction),
      providerTransactionId: txnId,
      subscriptionId: subscription,
      customerId: customer,
    });
    await updateBillingOrder({ order, transactionId: txnId, paidAt, settledCurrency: totals.currency, settledAmount: totals.amount, subscriptionId: subscription });
    return;
  }
  throw new Error("The Paddle renewal does not match an active account or team subscription.");
}

async function handleSubscriptionEvent(eventType: string, data: Record<string, unknown>): Promise<void> {
  const id = text(data.id);
  if (!id) return;
  const custom = metadata(data);
  const orderId = text(custom.orderId);
  const customer = text(data.customerId) ?? text(data.customer_id);
  const scheduledChange = asRecord(data.scheduledChange ?? data.scheduled_change);
  const currentPeriod = asRecord(data.currentBillingPeriod ?? data.current_billing_period);
  const periodEnd = dateValue(currentPeriod.endsAt ?? currentPeriod.ends_at);
  const status = text(data.status)?.toLowerCase();
  const cancelScheduled = text(scheduledChange.action)?.toLowerCase() === "cancel";

  if (orderId) {
    await BillingOrder.updateOne(
      { orderId, provider: "paddle" },
      { $set: { providerSubscriptionId: id } },
    ).exec();
  }

  const user = await User.findOne({ paddleSubscriptionId: id }).exec()
    ?? (orderId ? await BillingOrder.findOne({ orderId, provider: "paddle" }).then((order) => order ? User.findById(order.userId).exec() : null) : null);
  if (user) {
    const changes: Record<string, unknown> = {};
    if (customer) changes.paddleCustomerId = customer;
    if (user.billingProductKey && getBillingProduct(user.billingProductKey).kind === "subscription") changes.paddleSubscriptionId = id;
    if (user.plan !== "lifetime" && periodEnd && ["active", "canceling", "past_due"].includes(status ?? "")) changes.planExpiresAt = periodEnd;
    if (eventType === "subscription.canceled" || status === "canceled") {
      changes.billingRenewalStatus = "canceled";
      changes.cancelAtPeriodEnd = false;
      if (user.plan !== "lifetime") {
        if (periodEnd && periodEnd.getTime() > Date.now()) changes.planExpiresAt = periodEnd;
        else if (!periodEnd) changes.planExpiresAt = dateValue(data.canceledAt ?? data.canceled_at) ?? new Date();
      }
    } else if (eventType === "subscription.past_due" || status === "past_due") {
      changes.billingRenewalStatus = "past_due";
    } else if (cancelScheduled) {
      changes.billingRenewalStatus = "canceling";
      changes.cancelAtPeriodEnd = true;
    } else if (status === "active" || eventType === "subscription.activated" || eventType === "subscription.resumed") {
      changes.billingRenewalStatus = "active";
      changes.cancelAtPeriodEnd = false;
    }
    if (Object.keys(changes).length) await User.updateOne({ _id: user._id }, { $set: changes }).exec();
  }

  const team = await Team.findOne({ paddleSubscriptionId: id }).exec()
    ?? (orderId ? await Team.findOne({ billingOrderId: orderId }).exec() : null);
  if (team) {
    const changes: Record<string, unknown> = {};
    if (customer) changes.paddleCustomerId = customer;
    if (periodEnd && ["active", "canceling", "past_due"].includes(status ?? "")) changes.planExpiresAt = periodEnd;
    if (eventType === "subscription.canceled" || status === "canceled") {
      changes.billingRenewalStatus = "canceled";
      changes.cancelAtPeriodEnd = false;
      changes.status = periodEnd && periodEnd.getTime() > Date.now() ? "canceling" : "expired";
      if (periodEnd) changes.planExpiresAt = periodEnd;
      else changes.planExpiresAt = dateValue(data.canceledAt ?? data.canceled_at) ?? new Date();
    } else if (eventType === "subscription.past_due" || status === "past_due") {
      changes.billingRenewalStatus = "past_due";
    } else if (cancelScheduled) {
      changes.billingRenewalStatus = "canceling";
      changes.cancelAtPeriodEnd = true;
      changes.status = "canceling";
    } else if (status === "active" || eventType === "subscription.activated" || eventType === "subscription.resumed") {
      changes.billingRenewalStatus = "active";
      changes.cancelAtPeriodEnd = false;
      changes.status = "active";
    }
    if (Object.keys(changes).length) await Team.updateOne({ _id: team._id }, { $set: changes }).exec();
  }
}

async function handlePaddleEvent(eventType: string, data: Record<string, unknown>): Promise<void> {
  if (eventType === "transaction.completed") {
    await handleTransactionCompleted(data);
    return;
  }
  if (eventType.startsWith("subscription.")) await handleSubscriptionEvent(eventType, data);
}

async function claimEvent(eventId: string, eventType: string, reference: string | null): Promise<boolean> {
  const now = new Date();
  try {
    await PaddleEvent.create({
      eventId,
      eventType,
      reference,
      status: "received",
      expiresAt: new Date(now.getTime() + EVENT_RETENTION_MS),
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  const claimed = await PaddleEvent.findOneAndUpdate(
    {
      eventId,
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
  const secret = getPaddleWebhookSecret();
  if (!secret) return errorResponse("Paddle webhook verification is not configured.", 503, "PADDLE_NOT_CONFIGURED");

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse("Webhook body could not be read.", 400, "INVALID_WEBHOOK_BODY");
  }
  const signature = request.headers.get("paddle-signature");
  if (!signature) return errorResponse("Paddle signature is missing.", 401, "INVALID_WEBHOOK_SIGNATURE");

  let event: PaddleWebhookEvent;
  try {
    event = await getPaddleClient().webhooks.unmarshal(rawBody, secret, signature) as PaddleWebhookEvent;
  } catch {
    return errorResponse("Paddle webhook signature is invalid or too old.", 401, "INVALID_WEBHOOK_SIGNATURE");
  }

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(rawBody) as unknown;
  } catch {
    return errorResponse("Webhook body is not valid JSON.", 400, "INVALID_WEBHOOK_JSON");
  }
  const parsedBody = WebhookBodySchema.safeParse(rawPayload);
  if (!parsedBody.success || event.eventId !== parsedBody.data.event_id || event.eventType !== parsedBody.data.event_type) {
    return errorResponse("Webhook payload is invalid.", 400, "INVALID_WEBHOOK_PAYLOAD");
  }
  const eventData = asRecord(event.data);
  const reference = text(eventData.id) ?? text(eventData.subscriptionId) ?? text(eventData.subscription_id);

  try {
    await connectToDatabase();
    const claimed = await claimEvent(event.eventId, event.eventType, reference);
    if (!claimed) {
      const existing = await PaddleEvent.findOne({ eventId: event.eventId }).lean().exec();
      if (existing?.status === "processed") return successResponse({ received: true, duplicate: true });
      return errorResponse("Webhook event is already being processed. Paddle may retry shortly.", 503, "WEBHOOK_IN_PROGRESS");
    }

    try {
      await handlePaddleEvent(event.eventType, eventData);
      await PaddleEvent.updateOne(
        { eventId: event.eventId },
        { $set: { status: "processed", processedAt: new Date() }, $unset: { leaseUntil: "" } },
      ).exec();
      return successResponse({ received: true });
    } catch (error) {
      await PaddleEvent.updateOne(
        { eventId: event.eventId },
        { $set: { status: "failed" }, $unset: { leaseUntil: "" } },
      ).exec();
      console.error("[ContractClear AI] Paddle webhook processing failed:", error instanceof Error ? error.name : "unknown error");
      return errorResponse("Webhook could not be processed. Paddle can retry this event.", 500, "WEBHOOK_PROCESSING_FAILED");
    }
  } catch (error) {
    console.error("[ContractClear AI] Paddle webhook handling failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Webhook could not be processed. Paddle can retry this event.", 500, "WEBHOOK_PROCESSING_FAILED");
  }
}
