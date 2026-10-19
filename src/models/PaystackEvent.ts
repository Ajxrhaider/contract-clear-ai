import mongoose, { Schema, type Model } from "mongoose";

export type PaystackEventStatus = "received" | "processing" | "processed" | "failed";

export interface PaystackEventRecord {
  eventKey: string;
  eventName: string;
  reference?: string | null;
  status: PaystackEventStatus;
  leaseUntil?: Date | null;
  processedAt?: Date | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const PaystackEventSchema = new Schema<PaystackEventRecord>(
  {
    eventKey: { type: String, required: true, trim: true },
    eventName: { type: String, required: true, trim: true },
    reference: { type: String, trim: true, default: null },
    status: {
      type: String,
      enum: ["received", "processing", "processed", "failed"],
      default: "received",
      required: true,
    },
    leaseUntil: { type: Date, default: null },
    processedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

PaystackEventSchema.index({ eventKey: 1 }, { unique: true, name: "paystack_event_key_unique" });
PaystackEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "paystack_event_ttl" });

const PaystackEvent =
  (mongoose.models.PaystackEvent as Model<PaystackEventRecord> | undefined) ??
  mongoose.model<PaystackEventRecord>("PaystackEvent", PaystackEventSchema);

export default PaystackEvent;
