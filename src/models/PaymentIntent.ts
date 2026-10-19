import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { BillingProvider } from "@/lib/billing-catalog";

export type PaymentIntentStatus = "pending" | "paid" | "consumed" | "failed";

export interface PaymentIntentRecord {
  reference: string;
  email: string;
  productKey: "guest_scan";
  provider: BillingProvider;
  amount: number;
  currency: string;
  expectedPriceId?: string | null;
  status: PaymentIntentStatus;
  userId?: Types.ObjectId | null;
  consumedAt?: Date | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const PaymentIntentSchema = new Schema<PaymentIntentRecord>(
  {
    reference: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    productKey: { type: String, enum: ["guest_scan"], required: true, default: "guest_scan" },
    provider: { type: String, enum: ["paystack", "paddle"], required: true, default: "paystack" },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, uppercase: true, trim: true },
    expectedPriceId: { type: String, trim: true, default: null },
    status: {
      type: String,
      enum: ["pending", "paid", "consumed", "failed"],
      required: true,
      default: "pending",
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    consumedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

PaymentIntentSchema.index({ reference: 1 }, { unique: true, name: "payment_intent_reference_unique" });
PaymentIntentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "payment_intent_ttl" });

const PaymentIntent =
  (mongoose.models.PaymentIntent as Model<PaymentIntentRecord> | undefined) ??
  mongoose.model<PaymentIntentRecord>("PaymentIntent", PaymentIntentSchema);

export default PaymentIntent;
