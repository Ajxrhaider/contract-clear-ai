import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface ScanCreditGrantRecord {
  userId: Types.ObjectId;
  orderId: string;
  creditsPurchased: number;
  creditsRemaining: number;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const ScanCreditGrantSchema = new Schema<ScanCreditGrantRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: String, required: true, trim: true },
    creditsPurchased: { type: Number, required: true, min: 1 },
    creditsRemaining: { type: Number, required: true, min: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

ScanCreditGrantSchema.index({ orderId: 1 }, { unique: true, name: "scan_credit_order_unique" });
ScanCreditGrantSchema.index({ userId: 1, expiresAt: 1, createdAt: 1 }, { name: "scan_credit_user_expiry" });
ScanCreditGrantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "scan_credit_ttl" });

const ScanCreditGrant =
  (mongoose.models.ScanCreditGrant as Model<ScanCreditGrantRecord> | undefined) ??
  mongoose.model<ScanCreditGrantRecord>("ScanCreditGrant", ScanCreditGrantSchema);

export default ScanCreditGrant;
