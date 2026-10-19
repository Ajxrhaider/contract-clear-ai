import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { BillingProductKey, BillingProvider, PaidPlan, SubscriptionInterval } from "@/lib/billing-catalog";

export type UserPlan = "free" | "guest" | PaidPlan | "lifetime";
export type BillingRenewalStatus = "none" | "active" | "canceling" | "canceled" | "past_due" | "action_required";

export const USER_PLAN_LIMITS: Record<UserPlan, number> = {
  free: -1,
  guest: 1,
  basic: 5,
  standard: 12,
  plus: 30,
  pro: 50,
  lifetime: 10,
};

export interface UserRecord {
  name?: string | null;
  email?: string | null;
  emailVerified?: Date | null;
  image?: string | null;
  passwordHash?: string | null;
  plan: UserPlan;
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt?: Date | null;
  planExpiresAt?: Date | null;
  contractVaultEnabled: boolean;
  contractVaultConsentAt?: Date | null;
  contractVaultConsentVersion?: string | null;
  billingProvider?: BillingProvider | null;
  billingProductKey?: BillingProductKey | null;
  billingInterval?: SubscriptionInterval | null;
  billingRenewalStatus: BillingRenewalStatus;
  cancelAtPeriodEnd: boolean;
  paddleCustomerId?: string | null;
  paddleSubscriptionId?: string | null;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackSubscriptionEmailToken?: string | null;
  paystackPlanCode?: string | null;
  lastPaystackReference?: string | null;
  paystackLastPaidAt?: Date | null;
  lastPaddleTransactionId?: string | null;
  paddleLastPaidAt?: Date | null;
  lifetimePurchasedAt?: Date | null;
  lifetimePurchaseProvider?: BillingProvider | null;
  teamId?: Types.ObjectId | null;
  teamRole?: "owner" | "member" | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const UserSchema = new Schema<UserRecord>(
  {
    name: { type: String, trim: true, default: null },
    email: { type: String, lowercase: true, trim: true, default: undefined },
    emailVerified: { type: Date, default: null },
    image: { type: String, trim: true, default: null },
    passwordHash: { type: String, select: false, default: null },
    plan: {
      type: String,
      enum: Object.keys(USER_PLAN_LIMITS),
      default: "free",
      required: true,
    },
    scanQuota: { type: Number, default: USER_PLAN_LIMITS.free, min: -1, required: true },
    scansUsed: { type: Number, default: 0, min: 0, required: true },
    quotaResetsAt: { type: Date, default: null },
    planExpiresAt: { type: Date, default: null },
    contractVaultEnabled: { type: Boolean, default: false, required: true },
    contractVaultConsentAt: { type: Date, default: null },
    contractVaultConsentVersion: { type: String, trim: true, default: null },
    billingProvider: { type: String, enum: ["paystack", "paddle"], default: null },
    billingProductKey: { type: String, default: null },
    billingInterval: { type: String, enum: ["monthly", "annual"], default: null },
    billingRenewalStatus: {
      type: String,
      enum: ["none", "active", "canceling", "canceled", "past_due", "action_required"],
      default: "none",
      required: true,
    },
    cancelAtPeriodEnd: { type: Boolean, default: false, required: true },
    paddleCustomerId: { type: String, trim: true, default: null },
    paddleSubscriptionId: { type: String, trim: true, default: null },
    paystackCustomerCode: { type: String, trim: true, default: null },
    paystackSubscriptionCode: { type: String, trim: true, default: null },
    paystackSubscriptionEmailToken: { type: String, trim: true, default: null },
    paystackPlanCode: { type: String, trim: true, default: null },
    lastPaystackReference: { type: String, trim: true, default: null },
    paystackLastPaidAt: { type: Date, default: null },
    lastPaddleTransactionId: { type: String, trim: true, default: null },
    paddleLastPaidAt: { type: Date, default: null },
    lifetimePurchasedAt: { type: Date, default: null },
    lifetimePurchaseProvider: { type: String, enum: ["paystack", "paddle"], default: null },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    teamRole: { type: String, enum: ["owner", "member"], default: null },
  },
  { timestamps: true, minimize: false, versionKey: false },
);

UserSchema.index({ email: 1 }, { unique: true, sparse: true, name: "user_email_unique" });
UserSchema.index({ paystackCustomerCode: 1 }, { sparse: true, name: "user_paystack_customer" });
UserSchema.index({ paystackSubscriptionCode: 1 }, { sparse: true, name: "user_paystack_subscription" });
UserSchema.index({ paddleCustomerId: 1 }, { sparse: true, name: "user_paddle_customer" });
UserSchema.index({ paddleSubscriptionId: 1 }, { sparse: true, name: "user_paddle_subscription" });
UserSchema.index({ teamId: 1 }, { sparse: true, name: "user_team" });

const User =
  (mongoose.models.User as Model<UserRecord> | undefined) ??
  mongoose.model<UserRecord>("User", UserSchema);

export default User;
