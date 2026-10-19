import { Types, type HydratedDocument } from "mongoose";
import {
  getBillingProduct,
  getCreditExpiry,
  getQuotaPeriodEnd,
  getSubscriptionPeriodEnd,
  PLAN_ENTITLEMENTS,
  type BillingProductKey,
  type BillingProvider,
  type PaidPlan,
  type SubscriptionInterval,
} from "@/lib/billing-catalog";
import { connectToDatabase } from "@/lib/mongodb";
import BillingOrder, { type BillingOrderRecord } from "@/models/BillingOrder";
import ScanCreditGrant from "@/models/ScanCreditGrant";
import Team from "@/models/Team";
import User from "@/models/User";

export class BillingEntitlementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BillingEntitlementError";
  }
}

function validPeriodEnd(value: Date | null | undefined, paidAt: Date, fallback: Date): Date {
  return value && !Number.isNaN(value.getTime()) && value.getTime() > paidAt.getTime() ? value : fallback;
}

function periodEndForProduct(key: BillingProductKey, paidAt: Date, providerPeriodEnd?: Date | null): Date {
  const product = getBillingProduct(key);
  const interval: SubscriptionInterval = product.interval ?? "monthly";
  return validPeriodEnd(providerPeriodEnd, paidAt, getSubscriptionPeriodEnd(interval, paidAt));
}

export async function updateBillingOrder(input: {
  order: HydratedDocument<BillingOrderRecord>;
  transactionId: string;
  paidAt: Date;
  settledCurrency?: string | null;
  settledAmount?: number | null;
  subscriptionId?: string | null;
}): Promise<void> {
  const update: Record<string, unknown> = {
    status: "paid",
    lastProcessedProviderTransactionId: input.transactionId,
  };
  if (input.order.status === "pending") update.providerReference = input.transactionId;
  update.paidAt = input.paidAt;
  if (input.settledCurrency) update.settledCurrency = input.settledCurrency.toUpperCase();
  if (typeof input.settledAmount === "number" && Number.isFinite(input.settledAmount)) update.settledAmount = input.settledAmount;
  if (input.subscriptionId) update.providerSubscriptionId = input.subscriptionId;
  const filter: Record<string, unknown> = {
    _id: input.order._id,
    lastProcessedProviderTransactionId: { $ne: input.transactionId },
    $or: [{ paidAt: null }, { paidAt: { $lte: input.paidAt } }],
  };
  // Concurrent retries of a first payment must not rewrite the saved initial reference after
  // another handler has already moved the order out of pending.
  if (input.order.status === "pending") filter.status = "pending";
  await BillingOrder.updateOne(filter, { $set: update }).exec();
}

export async function activatePersonalSubscription(input: {
  userId: Types.ObjectId;
  productKey: BillingProductKey;
  provider: BillingProvider;
  paidAt: Date;
  providerPeriodEnd?: Date | null;
  providerTransactionId: string;
  subscriptionId?: string | null;
  customerId?: string | null;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackEmailToken?: string | null;
  paystackPlanCode?: string | null;
}): Promise<void> {
  const product = getBillingProduct(input.productKey);
  if (product.kind !== "subscription" || !product.plan || !product.interval) {
    throw new BillingEntitlementError("This catalog item is not a personal recurring plan.");
  }
  await connectToDatabase();
  const user = await User.findById(input.userId).exec();
  if (!user) throw new BillingEntitlementError("The subscription owner account was not found.");

  // Lifetime is a permanent entitlement. A late retry from its old Pro subscription must never
  // overwrite the lifetime plan or reset a quota with a stale invoice.
  if (user.plan === "lifetime" && user.lifetimePurchasedAt) return;

  const plan = product.plan as PaidPlan;
  const planEnd = periodEndForProduct(input.productKey, input.paidAt, input.providerPeriodEnd);
  const quotaReset = getQuotaPeriodEnd(plan, input.paidAt);
  const fields: Record<string, unknown> = {
    plan,
    scanQuota: PLAN_ENTITLEMENTS[plan].scanQuota,
    scansUsed: 0,
    quotaResetsAt: quotaReset,
    planExpiresAt: planEnd,
    billingProvider: input.provider,
    billingProductKey: input.productKey,
    billingInterval: product.interval,
    billingRenewalStatus: "active",
    cancelAtPeriodEnd: false,
  };

  if (input.provider === "paystack") {
    fields.paystackCustomerCode = input.paystackCustomerCode ?? user.paystackCustomerCode ?? null;
    fields.paystackSubscriptionCode = input.paystackSubscriptionCode ?? user.paystackSubscriptionCode ?? null;
    fields.paystackSubscriptionEmailToken = input.paystackEmailToken ?? user.paystackSubscriptionEmailToken ?? null;
    fields.paystackPlanCode = input.paystackPlanCode ?? user.paystackPlanCode ?? null;
    fields.lastPaystackReference = input.providerTransactionId;
    fields.paystackLastPaidAt = input.paidAt;
    await User.updateOne(
      { _id: user._id, lastPaystackReference: { $ne: input.providerTransactionId }, $or: [{ paystackLastPaidAt: null }, { paystackLastPaidAt: { $lte: input.paidAt } }] },
      { $set: fields },
    ).exec();
    return;
  }

  fields.paddleCustomerId = input.customerId ?? user.paddleCustomerId ?? null;
  fields.paddleSubscriptionId = input.subscriptionId ?? user.paddleSubscriptionId ?? null;
  fields.lastPaddleTransactionId = input.providerTransactionId;
  fields.paddleLastPaidAt = input.paidAt;
  await User.updateOne(
    { _id: user._id, lastPaddleTransactionId: { $ne: input.providerTransactionId }, $or: [{ paddleLastPaidAt: null }, { paddleLastPaidAt: { $lte: input.paidAt } }] },
    { $set: fields },
  ).exec();
}

export async function activateTeamSubscription(input: {
  order: HydratedDocument<BillingOrderRecord>;
  productKey: BillingProductKey;
  provider: BillingProvider;
  paidAt: Date;
  providerPeriodEnd?: Date | null;
  providerTransactionId: string;
  subscriptionId?: string | null;
  customerId?: string | null;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackEmailToken?: string | null;
  paystackPlanCode?: string | null;
}): Promise<void> {
  const product = getBillingProduct(input.productKey);
  if (product.kind !== "team_subscription" || !product.seats || !product.interval) {
    throw new BillingEntitlementError("This catalog item is not a team subscription.");
  }
  await connectToDatabase();
  const owner = await User.findById(input.order.userId).exec();
  if (!owner) throw new BillingEntitlementError("The team owner account was not found.");

  let team = await Team.findOne({ billingOrderId: input.order.orderId }).exec();
  if (!team) {
    const conflicting = await Team.findOne({ ownerId: owner._id, status: { $in: ["active", "canceling"] }, planExpiresAt: { $gt: new Date() } }).exec();
    if (conflicting && String(conflicting._id) !== String(input.order.teamId ?? "")) {
      throw new BillingEntitlementError("The account already has a different active team subscription.");
    }
    const quota = product.seats * 50;
    team = await Team.create({
      ownerId: owner._id,
      name: input.order.teamName?.trim() || `${owner.name?.trim() || owner.email?.split("@")[0] || "My"}'s team`,
      memberIds: [owner._id],
      seatCount: product.seats,
      seatsTaken: 1,
      reservedSeats: 0,
      scansPerSeatMonthly: 50,
      scanQuota: quota,
      scansUsed: 0,
      quotaResetsAt: getQuotaPeriodEnd("subscription", input.paidAt),
      planExpiresAt: periodEndForProduct(input.productKey, input.paidAt, input.providerPeriodEnd),
      status: "active",
      billingProvider: input.provider,
      billingProductKey: input.productKey,
      billingRenewalStatus: "active",
      cancelAtPeriodEnd: false,
      billingOrderId: input.order.orderId,
      ...(input.provider === "paystack" ? {
        paystackCustomerCode: input.paystackCustomerCode ?? null,
        paystackSubscriptionCode: input.paystackSubscriptionCode ?? null,
        paystackSubscriptionEmailToken: input.paystackEmailToken ?? null,
        paystackPlanCode: input.paystackPlanCode ?? null,
        lastPaystackReference: input.providerTransactionId,
        paystackLastPaidAt: input.paidAt,
      } : {
        paddleCustomerId: input.customerId ?? null,
        paddleSubscriptionId: input.subscriptionId ?? null,
        lastPaddleTransactionId: input.providerTransactionId,
        paddleLastPaidAt: input.paidAt,
      }),
    });
  } else {
    const alreadyProcessed = input.provider === "paystack"
      ? team.lastPaystackReference === input.providerTransactionId
      : team.lastPaddleTransactionId === input.providerTransactionId;
    if (alreadyProcessed) return;

    const updatedPlanEnd = periodEndForProduct(input.productKey, input.paidAt, input.providerPeriodEnd);
    const update: Record<string, unknown> = {
      seatCount: product.seats,
      scanQuota: product.seats * 50,
      scansUsed: 0,
      quotaResetsAt: getQuotaPeriodEnd("subscription", input.paidAt),
      planExpiresAt: updatedPlanEnd,
      status: "active",
      billingProvider: input.provider,
      billingProductKey: input.productKey,
      billingRenewalStatus: "active",
      cancelAtPeriodEnd: false,
    };
    if (input.provider === "paystack") {
      update.paystackCustomerCode = input.paystackCustomerCode ?? team.paystackCustomerCode ?? null;
      update.paystackSubscriptionCode = input.paystackSubscriptionCode ?? team.paystackSubscriptionCode ?? null;
      update.paystackSubscriptionEmailToken = input.paystackEmailToken ?? team.paystackSubscriptionEmailToken ?? null;
      update.paystackPlanCode = input.paystackPlanCode ?? team.paystackPlanCode ?? null;
      update.lastPaystackReference = input.providerTransactionId;
      update.paystackLastPaidAt = input.paidAt;
    } else {
      update.paddleCustomerId = input.customerId ?? team.paddleCustomerId ?? null;
      update.paddleSubscriptionId = input.subscriptionId ?? team.paddleSubscriptionId ?? null;
      update.lastPaddleTransactionId = input.providerTransactionId;
      update.paddleLastPaidAt = input.paidAt;
    }
    const teamUpdateFilter: Record<string, unknown> = { _id: team._id };
    if (input.provider === "paystack") {
      teamUpdateFilter.lastPaystackReference = { $ne: input.providerTransactionId };
      teamUpdateFilter.$or = [{ paystackLastPaidAt: null }, { paystackLastPaidAt: { $lte: input.paidAt } }];
    } else {
      teamUpdateFilter.lastPaddleTransactionId = { $ne: input.providerTransactionId };
      teamUpdateFilter.$or = [{ paddleLastPaidAt: null }, { paddleLastPaidAt: { $lte: input.paidAt } }];
    }
    await Team.updateOne(teamUpdateFilter, { $set: update }).exec();
  }

  await User.updateOne(
    { _id: owner._id, $or: [{ teamId: null }, { teamId: team._id }] },
    { $set: { teamId: team._id, teamRole: "owner" } },
  ).exec();
  await BillingOrder.updateOne({ _id: input.order._id }, { $set: { teamId: team._id } }).exec();
}

export async function grantScanPack(input: {
  order: BillingOrderRecord;
  productKey: BillingProductKey;
  paidAt: Date;
}): Promise<void> {
  const product = getBillingProduct(input.productKey);
  if (product.kind !== "scan_pack" || !product.scanCredits) {
    throw new BillingEntitlementError("This catalog item is not a scan-credit pack.");
  }
  await connectToDatabase();
  try {
    await ScanCreditGrant.create({
      userId: input.order.userId,
      orderId: input.order.orderId,
      creditsPurchased: product.scanCredits,
      creditsRemaining: product.scanCredits,
      expiresAt: getCreditExpiry(input.paidAt),
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

export async function activateLifetimePurchase(input: {
  order: BillingOrderRecord;
  provider: BillingProvider;
  paidAt: Date;
  providerTransactionId: string;
}): Promise<{ userId: Types.ObjectId }> {
  await connectToDatabase();
  const user = await User.findById(input.order.userId).exec();
  if (!user) throw new BillingEntitlementError("The Lifetime purchase account was not found.");
  await User.updateOne(
    { _id: user._id, lifetimePurchasedAt: null },
    {
      $set: {
        plan: "lifetime",
        scanQuota: PLAN_ENTITLEMENTS.lifetime.scanQuota,
        scansUsed: 0,
        quotaResetsAt: getQuotaPeriodEnd("lifetime", input.paidAt),
        planExpiresAt: null,
        contractVaultEnabled: false,
        lifetimePurchasedAt: input.paidAt,
        lifetimePurchaseProvider: input.provider,
      },
    },
  ).exec();
  return { userId: user._id };
}
