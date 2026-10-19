import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { BillingProductKey, BillingProvider } from "@/lib/billing-catalog";

export type BillingOrderStatus = "pending" | "paid" | "failed" | "expired";

export interface BillingOrderRecord {
  orderId: string;
  userId: Types.ObjectId;
  productKey: BillingProductKey;
  provider: BillingProvider;
  providerReference: string;
  expectedPriceId?: string | null;
  paystackPlanCode?: string | null;
  currency: string;
  amount: number;
  settledCurrency?: string | null;
  settledAmount?: number | null;
  status: BillingOrderStatus;
  teamName?: string | null;
  teamId?: Types.ObjectId | null;
  providerSubscriptionId?: string | null;
  lastProcessedProviderTransactionId?: string | null;
  paidAt?: Date | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const BillingOrderSchema = new Schema<BillingOrderRecord>(
  {
    orderId: { type: String, required: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    productKey: { type: String, required: true },
    provider: { type: String, enum: ["paystack", "paddle"], required: true },
    providerReference: { type: String, required: true, trim: true },
    expectedPriceId: { type: String, trim: true, default: null },
    paystackPlanCode: { type: String, trim: true, default: null },
    currency: { type: String, required: true, uppercase: true, trim: true },
    amount: { type: Number, required: true, min: 1 },
    settledCurrency: { type: String, uppercase: true, trim: true, default: null },
    settledAmount: { type: Number, min: 0, default: null },
    status: { type: String, enum: ["pending", "paid", "failed", "expired"], required: true, default: "pending" },
    teamName: { type: String, trim: true, maxlength: 80, default: null },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    providerSubscriptionId: { type: String, trim: true, default: null },
    lastProcessedProviderTransactionId: { type: String, trim: true, default: null },
    paidAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

BillingOrderSchema.index({ orderId: 1 }, { unique: true, name: "billing_order_id_unique" });
BillingOrderSchema.index({ provider: 1, providerReference: 1 }, { unique: true, name: "billing_order_reference_unique" });
BillingOrderSchema.index({ userId: 1, createdAt: -1 }, { name: "billing_order_user_created" });
BillingOrderSchema.index({ providerSubscriptionId: 1 }, { sparse: true, name: "billing_order_subscription" });

const BillingOrder =
  (mongoose.models.BillingOrder as Model<BillingOrderRecord> | undefined) ??
  mongoose.model<BillingOrderRecord>("BillingOrder", BillingOrderSchema);

export default BillingOrder;
