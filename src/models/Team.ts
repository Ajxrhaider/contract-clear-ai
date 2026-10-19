import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { BillingProductKey, BillingProvider } from "@/lib/billing-catalog";
import type { BillingRenewalStatus } from "@/models/User";

export type TeamSeatCount = 5 | 10 | 25;
export type TeamStatus = "active" | "canceling" | "expired";

export interface TeamRecord {
  ownerId: Types.ObjectId;
  name: string;
  memberIds: Types.ObjectId[];
  seatCount: TeamSeatCount;
  seatsTaken: number;
  reservedSeats: number;
  scansPerSeatMonthly: 50;
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt: Date;
  planExpiresAt: Date;
  status: TeamStatus;
  billingProvider: BillingProvider;
  billingProductKey: BillingProductKey;
  billingRenewalStatus: BillingRenewalStatus;
  cancelAtPeriodEnd: boolean;
  paddleCustomerId?: string | null;
  paddleSubscriptionId?: string | null;
  paystackCustomerCode?: string | null;
  paystackSubscriptionCode?: string | null;
  paystackSubscriptionEmailToken?: string | null;
  paystackPlanCode?: string | null;
  billingOrderId: string;
  lastPaystackReference?: string | null;
  paystackLastPaidAt?: Date | null;
  lastPaddleTransactionId?: string | null;
  paddleLastPaidAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const TeamSchema = new Schema<TeamRecord>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    memberIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    seatCount: { type: Number, enum: [5, 10, 25], required: true },
    seatsTaken: { type: Number, required: true, min: 1 },
    reservedSeats: { type: Number, required: true, min: 0, default: 0 },
    scansPerSeatMonthly: { type: Number, required: true, default: 50, immutable: true },
    scanQuota: { type: Number, required: true, min: 50 },
    scansUsed: { type: Number, required: true, min: 0, default: 0 },
    quotaResetsAt: { type: Date, required: true },
    planExpiresAt: { type: Date, required: true },
    status: { type: String, enum: ["active", "canceling", "expired"], required: true, default: "active" },
    billingProvider: { type: String, enum: ["paystack", "paddle"], required: true },
    billingProductKey: { type: String, required: true },
    billingRenewalStatus: {
      type: String,
      enum: ["none", "active", "canceling", "canceled", "past_due", "action_required"],
      required: true,
    },
    cancelAtPeriodEnd: { type: Boolean, default: false, required: true },
    paddleCustomerId: { type: String, trim: true, default: null },
    paddleSubscriptionId: { type: String, trim: true, default: null },
    paystackCustomerCode: { type: String, trim: true, default: null },
    paystackSubscriptionCode: { type: String, trim: true, default: null },
    paystackSubscriptionEmailToken: { type: String, trim: true, default: null },
    paystackPlanCode: { type: String, trim: true, default: null },
    billingOrderId: { type: String, required: true, trim: true },
    lastPaystackReference: { type: String, trim: true, default: null },
    paystackLastPaidAt: { type: Date, default: null },
    lastPaddleTransactionId: { type: String, trim: true, default: null },
    paddleLastPaidAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

TeamSchema.index({ billingOrderId: 1 }, { unique: true, name: "team_billing_order_unique" });
TeamSchema.index({ ownerId: 1, status: 1 }, { name: "team_owner_status" });
TeamSchema.index({ memberIds: 1 }, { name: "team_member_ids" });
TeamSchema.index({ paystackSubscriptionCode: 1 }, { sparse: true, name: "team_paystack_subscription" });
TeamSchema.index({ paddleSubscriptionId: 1 }, { sparse: true, name: "team_paddle_subscription" });

const Team =
  (mongoose.models.Team as Model<TeamRecord> | undefined) ??
  mongoose.model<TeamRecord>("Team", TeamSchema);

export default Team;
