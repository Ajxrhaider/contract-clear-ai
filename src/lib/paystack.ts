import { createHmac, timingSafeEqual } from "node:crypto";
import { Types } from "mongoose";
import { z } from "zod";
import { getBillingProduct, getPaystackPlanCode, type BillingProductKey } from "@/lib/billing-catalog";
import { connectToDatabase } from "@/lib/mongodb";
import PaymentIntent from "@/models/PaymentIntent";

const PAYSTACK_API_BASE = "https://api.paystack.co";
const PAYMENT_INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class PaystackServiceError extends Error {
  constructor(message: string, public readonly statusCode = 503) {
    super(message);
    this.name = "PaystackServiceError";
  }
}

export class PaystackEntitlementError extends Error {
  constructor(message: string, public readonly statusCode = 402) {
    super(message);
    this.name = "PaystackEntitlementError";
  }
}

export function getPaystackProductAmount(key: BillingProductKey): number {
  return getBillingProduct(key).ngnKobo;
}

export function getPaystackApiKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) throw new PaystackServiceError("Paystack is not configured on the server.", 503);
  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function readPaystackResponse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new PaystackServiceError("Paystack returned an unreadable response.", 502);
  }

  if (!response.ok) {
    const message = isRecord(body) && typeof body.message === "string" ? body.message : "Payment request failed.";
    throw new PaystackServiceError(message.slice(0, 240), response.status >= 500 ? 502 : 400);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new PaystackServiceError("Paystack returned a response in an unexpected format.", 502);
  return parsed.data;
}

const PaystackPlanResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({
    amount: z.number().int(),
    currency: z.string(),
    interval: z.string(),
    plan_code: z.string().optional(),
  }).passthrough(),
}).passthrough();

export async function assertPaystackPlan(key: BillingProductKey): Promise<string> {
  const product = getBillingProduct(key);
  if (product.kind !== "subscription" && product.kind !== "team_subscription") {
    throw new PaystackServiceError("This purchase does not use a recurring Paystack plan.", 400);
  }
  const planCode = getPaystackPlanCode(key);
  if (!planCode) throw new PaystackServiceError(`Paystack plan code for ${key} is not configured.`, 503);

  const response = await fetch(`${PAYSTACK_API_BASE}/plan/${encodeURIComponent(planCode)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${getPaystackApiKey()}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const result = await readPaystackResponse(response, PaystackPlanResponseSchema);
  const expectedInterval = product.interval === "annual" ? "annually" : "monthly";
  if (
    !result.status ||
    result.data.amount !== product.ngnKobo ||
    result.data.currency !== "NGN" ||
    result.data.interval.toLowerCase() !== expectedInterval
  ) {
    throw new PaystackServiceError(
      `The configured Paystack ${key} plan must be NGN ${(product.ngnKobo / 100).toLocaleString("en-NG")} ${expectedInterval}.`,
      503,
    );
  }
  return planCode;
}

const InitializeResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({
    authorization_url: z.string().url(),
    access_code: z.string(),
    reference: z.string().min(1),
  }).passthrough(),
}).passthrough();

export interface InitializePaystackInput {
  email: string;
  productKey: BillingProductKey;
  metadata: Record<string, unknown>;
  callbackUrl: string;
  planCode?: string;
  reference?: string;
}

export interface InitializedPaystackTransaction {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
  amount: number;
}

export async function initializePaystackTransaction(
  input: InitializePaystackInput,
): Promise<InitializedPaystackTransaction> {
  if (input.reference && !/^[A-Za-z0-9_-]{6,100}$/.test(input.reference)) {
    throw new PaystackServiceError("The generated Paystack reference is invalid.", 500);
  }
  const amount = getPaystackProductAmount(input.productKey);
  const body: Record<string, unknown> = {
    email: input.email,
    currency: "NGN",
    callback_url: input.callbackUrl,
    metadata: input.metadata,
    ...(input.reference ? { reference: input.reference } : {}),
  };
  if (input.planCode) body.plan = input.planCode;
  else body.amount = amount;

  const response = await fetch(`${PAYSTACK_API_BASE}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getPaystackApiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const result = await readPaystackResponse(response, InitializeResponseSchema);
  if (!result.status) throw new PaystackServiceError("Paystack could not initialize the payment.", 502);
  return {
    authorizationUrl: result.data.authorization_url,
    accessCode: result.data.access_code,
    reference: result.data.reference,
    amount,
  };
}

export interface VerifiedPaystackTransaction {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string | null;
  metadata?: unknown;
  customer?: { email?: string | null };
}

const VerifyResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({
    status: z.string(),
    reference: z.string(),
    amount: z.number().int(),
    currency: z.string(),
    paid_at: z.string().nullable().optional(),
    metadata: z.unknown().optional(),
    customer: z.object({ email: z.string().nullable().optional() }).passthrough().optional(),
  }).passthrough(),
}).passthrough();

export async function verifyPaystackTransaction(reference: string): Promise<VerifiedPaystackTransaction> {
  const safeReference = reference.trim();
  if (!/^[A-Za-z0-9_-]{6,100}$/.test(safeReference)) {
    throw new PaystackEntitlementError("The payment reference is invalid.", 400);
  }

  const response = await fetch(`${PAYSTACK_API_BASE}/transaction/verify/${encodeURIComponent(safeReference)}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${getPaystackApiKey()}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const result = await readPaystackResponse(response, VerifyResponseSchema);
  if (!result.status || result.data.reference !== safeReference) {
    throw new PaystackEntitlementError("The payment reference could not be verified.", 402);
  }
  return result.data;
}

export function paystackSignatureIsValid(rawBody: string, signature: string | null): boolean {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret || !signature || !/^[a-f\d]{128}$/i.test(signature)) return false;
  const expected = Buffer.from(createHmac("sha512", secret).update(rawBody, "utf8").digest("hex"), "hex");
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function metadataObject(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
}

function safeDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addIntentTtl(date: Date): Date {
  return new Date(date.getTime() + PAYMENT_INTENT_TTL_MS);
}

function paymentUserId(metadata: Record<string, unknown>): string | null {
  const raw = typeof metadata.userId === "string" ? metadata.userId : null;
  return raw && Types.ObjectId.isValid(raw) ? raw : null;
}

function transactionEmail(transaction: VerifiedPaystackTransaction, fallback?: string | null): string | null {
  return transaction.customer?.email?.trim().toLowerCase() || fallback?.trim().toLowerCase() || null;
}

/** Verify a Nigeria one-off scan with Paystack and atomically consume its pass exactly once. */
export async function consumeGuestScanPass(input: {
  reference: string;
  email?: string | null;
  userId?: string | null;
}): Promise<{ reference: string; email: string }> {
  const transaction = await verifyPaystackTransaction(input.reference);
  const metadata = metadataObject(transaction.metadata);
  const expectedAmount = getPaystackProductAmount("guest_scan");
  const metadataProduct = metadata.productKey ?? metadata.tier;

  if (
    transaction.status.toLowerCase() !== "success" ||
    transaction.amount !== expectedAmount ||
    transaction.currency !== "NGN" ||
    metadataProduct !== "guest_scan"
  ) {
    throw new PaystackEntitlementError("This Paystack payment is not a confirmed single-scan purchase.", 402);
  }

  const paidAt = safeDate(transaction.paid_at);
  if (paidAt && Date.now() - paidAt.getTime() > PAYMENT_INTENT_TTL_MS) {
    throw new PaystackEntitlementError("This single-scan payment reference has expired.", 410);
  }

  const transactionUserId = paymentUserId(metadata);
  if (transactionUserId && transactionUserId !== (input.userId ?? null)) {
    throw new PaystackEntitlementError("This payment is linked to a different account.", 403);
  }
  const email = transactionEmail(transaction, input.email);
  if (!email) throw new PaystackEntitlementError("The verified payment does not contain a customer email.", 402);
  if (input.email && email !== input.email.trim().toLowerCase()) {
    throw new PaystackEntitlementError("The payment email does not match the supplied email.", 403);
  }

  await connectToDatabase();
  let intent = await PaymentIntent.findOne({ reference: transaction.reference }).exec();
  if (!intent) {
    try {
      intent = await PaymentIntent.create({
        reference: transaction.reference,
        email,
        productKey: "guest_scan",
        provider: "paystack",
        amount: expectedAmount,
        currency: "NGN",
        status: "paid",
        userId: transactionUserId ? new Types.ObjectId(transactionUserId) : null,
        expiresAt: addIntentTtl(new Date()),
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      intent = await PaymentIntent.findOne({ reference: transaction.reference }).exec();
    }
  }

  if (!intent) throw new PaystackEntitlementError("The payment could not be reserved. Please retry.", 409);
  if (intent.provider !== "paystack") throw new PaystackEntitlementError("This payment reference belongs to a different checkout provider.", 403);
  if (intent.expiresAt.getTime() <= Date.now()) throw new PaystackEntitlementError("This single-scan payment reference has expired.", 410);
  if (intent.status === "consumed") throw new PaystackEntitlementError("This single-scan payment has already been used.", 409);
  if (intent.userId && String(intent.userId) !== (input.userId ?? null)) {
    throw new PaystackEntitlementError("This payment is linked to a different account.", 403);
  }
  if (intent.email.toLowerCase() !== email) {
    throw new PaystackEntitlementError("The verified payment email does not match this payment record.", 403);
  }

  if (intent.status === "pending") {
    await PaymentIntent.updateOne({ _id: intent._id, status: "pending" }, { $set: { status: "paid" } }).exec();
  }
  const consumed = await PaymentIntent.findOneAndUpdate(
    { _id: intent._id, status: "paid", expiresAt: { $gt: new Date() } },
    { $set: { status: "consumed", consumedAt: new Date() } },
    { returnDocument: "after" },
  ).exec();
  if (!consumed) throw new PaystackEntitlementError("This single-scan payment has already been used or expired.", 409);
  return { reference: transaction.reference, email };
}

/** Consume a Paddle single-scan pass only after the signed Paddle webhook marks it paid. */
export async function consumePaddleGuestScanPass(input: {
  reference: string;
  email?: string | null;
  userId?: string | null;
}): Promise<{ reference: string; email: string }> {
  await connectToDatabase();
  const intent = await PaymentIntent.findOne({ reference: input.reference, provider: "paddle" }).exec();
  if (!intent) throw new PaystackEntitlementError("The Paddle payment reference was not found.", 404);
  if (intent.expiresAt.getTime() <= Date.now()) throw new PaystackEntitlementError("This single-scan payment reference has expired.", 410);
  if (intent.status !== "paid") throw new PaystackEntitlementError("Paddle has not confirmed this scan payment yet.", 402);
  if (intent.userId && String(intent.userId) !== (input.userId ?? null)) {
    throw new PaystackEntitlementError("This payment is linked to a different account.", 403);
  }
  const email = intent.email.toLowerCase();
  if (input.email && input.email.trim().toLowerCase() !== email) {
    throw new PaystackEntitlementError("The payment email does not match this payment record.", 403);
  }
  const consumed = await PaymentIntent.findOneAndUpdate(
    { _id: intent._id, status: "paid", expiresAt: { $gt: new Date() } },
    { $set: { status: "consumed", consumedAt: new Date() } },
    { returnDocument: "after" },
  ).exec();
  if (!consumed) throw new PaystackEntitlementError("This single-scan payment has already been used or expired.", 409);
  return { reference: input.reference, email };
}

export async function restoreGuestScanPass(reference: string): Promise<void> {
  await connectToDatabase();
  await PaymentIntent.updateOne(
    { reference, status: "consumed" },
    { $set: { status: "paid", consumedAt: null } },
  ).exec();
}

const SubscriptionResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.object({ email_token: z.string().optional(), subscription_code: z.string().optional() }).passthrough(),
}).passthrough();

const DisableSubscriptionResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z.unknown().optional(),
}).passthrough();

export async function disablePaystackSubscription(input: {
  subscriptionCode: string;
  emailToken?: string | null;
}): Promise<void> {
  const code = input.subscriptionCode.trim();
  if (!code) throw new PaystackServiceError("The Paystack subscription code is missing.", 409);
  let emailToken = input.emailToken?.trim() ?? "";

  if (!emailToken) {
    const lookup = await fetch(`${PAYSTACK_API_BASE}/subscription/${encodeURIComponent(code)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${getPaystackApiKey()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const found = await readPaystackResponse(lookup, SubscriptionResponseSchema);
    emailToken = found.data.email_token?.trim() ?? "";
  }
  if (!emailToken) throw new PaystackServiceError("Paystack did not return the subscription email token. Contact support to stop renewal.", 409);

  const response = await fetch(`${PAYSTACK_API_BASE}/subscription/disable`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getPaystackApiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ code, token: emailToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const result = await readPaystackResponse(response, DisableSubscriptionResponseSchema);
  if (!result.status) throw new PaystackServiceError("Paystack could not disable subscription renewal.", 502);
}
