import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import {
  getBillingProduct,
  getPaystackPlanCode,
  getPaddlePriceId,
  getProductAmount,
  type BillingProductKey,
  type BillingProvider,
} from "@/lib/billing-catalog";
import { connectToDatabase } from "@/lib/mongodb";
import { createPaddleTransaction, getPaddleClientToken } from "@/lib/paddle";
import {
  assertPaystackPlan,
  getPaystackProductAmount,
  initializePaystackTransaction,
  PaystackServiceError,
} from "@/lib/paystack";
import BillingOrder from "@/models/BillingOrder";
import PaymentIntent from "@/models/PaymentIntent";
import Team from "@/models/Team";
import type { UserRecord } from "@/models/User";

const PAYMENT_INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BILLING_ORDER_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class BillingCheckoutError extends Error {
  constructor(message: string, public readonly statusCode = 400, public readonly code = "BILLING_CHECKOUT_ERROR") {
    super(message);
    this.name = "BillingCheckoutError";
  }
}

function absoluteCallbackUrl(productKey: BillingProductKey): string {
  const explicit = process.env.PAYSTACK_CALLBACK_URL?.trim();
  const base = explicit || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!base) throw new BillingCheckoutError("NEXT_PUBLIC_APP_URL is not configured.", 503, "PAYMENT_URL_NOT_CONFIGURED");
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
      throw new Error("HTTPS is required outside localhost.");
    }
    parsed.pathname = "/payment/return";
    parsed.search = "";
    parsed.searchParams.set("provider", "paystack");
    parsed.searchParams.set("productKey", productKey);
    return parsed.toString();
  } catch {
    throw new BillingCheckoutError("The Paystack callback URL is not configured correctly.", 503, "PAYMENT_URL_NOT_CONFIGURED");
  }
}

function normalizedEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function hasActivePersonalSubscription(user: UserRecord): boolean {
  const activePeriod = Boolean(user.planExpiresAt && user.planExpiresAt.getTime() > Date.now());
  const paidPlan = ["basic", "standard", "plus", "pro"].includes(user.plan);
  const providerRecord = Boolean(user.paystackSubscriptionCode || user.paddleSubscriptionId);
  return activePeriod && (paidPlan || providerRecord);
}

function defaultTeamName(user: UserRecord): string {
  const owner = user.name?.trim() || user.email?.split("@")[0] || "My";
  const name = `${owner}'s team`;
  return name.slice(0, 80);
}

function validateTeamName(input: string | undefined, user: UserRecord): string {
  const name = input?.trim() || defaultTeamName(user);
  if (name.length < 2 || name.length > 80) {
    throw new BillingCheckoutError("Enter a team name between 2 and 80 characters.", 400, "INVALID_TEAM_NAME");
  }
  return name;
}

export interface BillingCheckoutRequest {
  productKey: BillingProductKey;
  provider: BillingProvider;
  email?: string;
  teamName?: string;
}

export async function initializeBillingCheckout(input: {
  request: BillingCheckoutRequest;
  user: (UserRecord & { _id: Types.ObjectId }) | null;
}): Promise<Record<string, unknown>> {
  const { request, user } = input;
  const product = getBillingProduct(request.productKey);
  const isGuestScan = product.kind === "single_scan";
  const email = normalizedEmail(user?.email) ?? normalizedEmail(request.email);

  if (!isGuestScan && !user) {
    throw new BillingCheckoutError("Sign in before purchasing a subscription, scan-credit pack, or team plan.", 401, "AUTHENTICATION_REQUIRED");
  }
  if (!email) {
    throw new BillingCheckoutError("Enter a valid email address for the payment receipt.", 400, "EMAIL_REQUIRED");
  }
  if (product.kind === "lifetime" && (
    user?.plan !== "pro" || !user.planExpiresAt || user.planExpiresAt.getTime() <= Date.now()
  )) {
    throw new BillingCheckoutError("Lifetime is available only to active Pro subscribers.", 403, "LIFETIME_PLAN_RESTRICTED");
  }
  if (product.kind === "subscription" && user && hasActivePersonalSubscription(user)) {
    throw new BillingCheckoutError("Your current subscription is still active. Cancel renewal and wait until its paid-through date before starting another plan.", 409, "ACTIVE_SUBSCRIPTION_EXISTS");
  }

  const teamName = product.kind === "team_subscription" && user
    ? validateTeamName(request.teamName, user)
    : null;
  if (product.kind === "team_subscription" && user) {
    if (user.teamId) {
      throw new BillingCheckoutError("Leave your current team before purchasing a separate team plan.", 409, "TEAM_MEMBERSHIP_EXISTS");
    }
    await connectToDatabase();
    const ownedActiveTeam = await Team.findOne({ ownerId: user._id, status: { $in: ["active", "canceling"] }, planExpiresAt: { $gt: new Date() } }).select("_id").lean().exec();
    if (ownedActiveTeam) {
      throw new BillingCheckoutError("Your account already has an active team plan. Manage it from the dashboard.", 409, "ACTIVE_TEAM_EXISTS");
    }
  }

  await connectToDatabase();
  const orderId = randomUUID();
  const expiresAt = new Date(Date.now() + BILLING_ORDER_TTL_MS);

  if (request.provider === "paystack") {
    if (!process.env.PAYSTACK_SECRET_KEY?.trim()) {
      throw new BillingCheckoutError("Paystack is not configured on the server.", 503, "PAYSTACK_NOT_CONFIGURED");
    }
    let planCode: string | undefined;
    if (product.kind === "subscription" || product.kind === "team_subscription") {
      planCode = await assertPaystackPlan(request.productKey);
    }

    // Persist an app-generated reference before contacting Paystack. The same reference is sent
    // upstream, so a fast webhook or a client/network timeout cannot leave a paid transaction
    // without a matching intent/order in MongoDB.
    const reference = `ccai-${randomUUID().replaceAll("-", "")}`;
    const callbackUrl = absoluteCallbackUrl(request.productKey);
    let paymentIntentId: Types.ObjectId | null = null;
    if (isGuestScan) {
      const intent = await PaymentIntent.create({
        reference,
        email,
        productKey: "guest_scan",
        provider: "paystack",
        amount: getPaystackProductAmount("guest_scan"),
        currency: "NGN",
        status: "pending",
        userId: user ? new Types.ObjectId(String(user._id)) : null,
        expiresAt: new Date(Date.now() + PAYMENT_INTENT_TTL_MS),
      });
      paymentIntentId = intent._id;
    } else if (user) {
      await BillingOrder.create({
        orderId,
        userId: user._id,
        productKey: request.productKey,
        provider: "paystack",
        providerReference: reference,
        paystackPlanCode: planCode ?? getPaystackPlanCode(request.productKey),
        currency: "NGN",
        amount: getProductAmount(request.productKey, "NGN"),
        status: "pending",
        teamName,
        expiresAt,
      });
    }

    let transaction;
    try {
      transaction = await initializePaystackTransaction({
        email,
        productKey: request.productKey,
        planCode,
        reference,
        callbackUrl,
        metadata: {
          product: "contract-clear-ai",
          productKey: request.productKey,
          ...(user ? { userId: String(user._id) } : {}),
          ...(product.kind === "single_scan" ? {} : { orderId }),
          ...(teamName ? { teamName } : {}),
        },
      });
    } catch (error) {
      // A definite client-side rejection did not create a usable checkout; network/5xx
      // failures are ambiguous, so keep the stable reference available for a possible webhook.
      if (error instanceof PaystackServiceError && error.statusCode >= 400 && error.statusCode < 500) {
        if (paymentIntentId) await PaymentIntent.updateOne({ _id: paymentIntentId, status: "pending" }, { $set: { status: "failed" } }).exec();
        else await BillingOrder.updateOne({ orderId, status: "pending" }, { $set: { status: "failed" } }).exec();
      }
      throw error;
    }

    if (transaction.reference !== reference) {
      if (paymentIntentId) {
        try {
          await PaymentIntent.updateOne({ _id: paymentIntentId, reference, status: "pending" }, { $set: { reference: transaction.reference } }).exec();
        } catch (error) {
          if ((error as { code?: number }).code !== 11000) throw error;
          const providerIntent = await PaymentIntent.findOne({ reference: transaction.reference, provider: "paystack" }).exec();
          if (
            !providerIntent ||
            providerIntent.email.toLowerCase() !== email ||
            String(providerIntent.userId ?? "") !== String(user?._id ?? "")
          ) throw error;
          await PaymentIntent.deleteOne({ _id: paymentIntentId, reference, status: "pending" }).exec();
        }
      } else {
        await BillingOrder.updateOne({ orderId, providerReference: reference }, { $set: { providerReference: transaction.reference } }).exec();
      }
    }

    return {
      provider: "paystack",
      productKey: request.productKey,
      reference: transaction.reference,
      authorizationUrl: transaction.authorizationUrl,
      amount: transaction.amount,
      currency: "NGN",
    };
  }

  const priceId = getPaddlePriceId(request.productKey);
  if (!priceId) {
    throw new BillingCheckoutError(`Paddle price ID for ${request.productKey} is not configured.`, 503, "PADDLE_PRICE_NOT_CONFIGURED");
  }
  const clientToken = getPaddleClientToken();
  if (!clientToken || !process.env.PADDLE_API_KEY?.trim()) {
    throw new BillingCheckoutError("Paddle server and client tokens are not configured.", 503, "PADDLE_NOT_CONFIGURED");
  }

  if (isGuestScan) {
    const placeholder = `init_${randomUUID().replaceAll("-", "")}`;
    const intent = await PaymentIntent.create({
      reference: placeholder,
      email,
      productKey: "guest_scan",
      provider: "paddle",
      amount: product.usdCents,
      currency: "USD",
      expectedPriceId: priceId,
      status: "pending",
      userId: user ? user._id : null,
      expiresAt: new Date(Date.now() + PAYMENT_INTENT_TTL_MS),
    });
    // Keep the expiring placeholder intent: a provider/network timeout can happen after Paddle
    // creates the transaction, and its signed webhook must still be able to attach the payment.
    const transaction = await createPaddleTransaction({
      productKey: request.productKey,
      priceId,
      customData: {
        product: "contract-clear-ai",
        productKey: request.productKey,
        paymentIntentId: String(intent._id),
      },
    });
    await PaymentIntent.updateOne({ _id: intent._id, reference: placeholder }, { $set: { reference: transaction.id } }).exec();
    return {
      provider: "paddle",
      productKey: request.productKey,
      transactionId: transaction.id,
      customerEmail: email,
      clientToken,
      environment: process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT?.trim() === "production" ? "production" : "sandbox",
    };
  }

  if (!user) throw new BillingCheckoutError("Sign in before purchasing this item.", 401, "AUTHENTICATION_REQUIRED");
  const placeholder = `init_${orderId.replaceAll("-", "")}`;
  await BillingOrder.create({
    orderId,
    userId: user._id,
    productKey: request.productKey,
    provider: "paddle",
    providerReference: placeholder,
    expectedPriceId: priceId,
    currency: "USD",
    amount: getProductAmount(request.productKey, "USD"),
    status: "pending",
    teamName,
    expiresAt,
  });

  try {
    const transaction = await createPaddleTransaction({
      productKey: request.productKey,
      priceId,
      customData: {
        product: "contract-clear-ai",
        productKey: request.productKey,
        orderId,
        userId: String(user._id),
      },
    });
    await BillingOrder.updateOne(
      { orderId, provider: "paddle", providerReference: placeholder },
      { $set: { providerReference: transaction.id } },
    ).exec();
    return {
      provider: "paddle",
      productKey: request.productKey,
      transactionId: transaction.id,
      clientToken,
      customerEmail: email,
      environment: process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT?.trim() === "production" ? "production" : "sandbox",
    };
  } catch (error) {
    // Keep the pending order with its init_ reference on ambiguous provider/network errors.
    // If Paddle created the transaction but the response was lost, signed webhook processing can
    // still bind it to this saved order and activate it exactly once.
    if (error instanceof Error && /Paddle is not configured/.test(error.message)) {
      throw new BillingCheckoutError("Paddle is not configured on the server.", 503, "PADDLE_NOT_CONFIGURED");
    }
    throw error;
  }
}

export function isBillingProvider(value: unknown): value is BillingProvider {
  return value === "paystack" || value === "paddle";
}

export function isValidCheckoutPrice(key: BillingProductKey, amount: number, currency: string): boolean {
  const expected = currency === "NGN" ? getPaystackProductAmount(key) : getProductAmount(key, "USD");
  return Number.isSafeInteger(amount) && amount === expected && (currency === "NGN" || currency === "USD");
}

export function isPaystackServiceError(error: unknown): error is PaystackServiceError {
  return error instanceof PaystackServiceError;
}
