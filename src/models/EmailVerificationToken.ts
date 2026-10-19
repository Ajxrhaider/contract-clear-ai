import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface EmailVerificationTokenRecord {
  tokenHash: string;
  userId: Types.ObjectId;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const EmailVerificationTokenSchema = new Schema<EmailVerificationTokenRecord>(
  {
    tokenHash: { type: String, required: true, trim: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

EmailVerificationTokenSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "email_verification_token_hash_unique" },
);
EmailVerificationTokenSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "email_verification_token_ttl" },
);

const EmailVerificationToken =
  (mongoose.models.EmailVerificationToken as Model<EmailVerificationTokenRecord> | undefined) ??
  mongoose.model<EmailVerificationTokenRecord>("EmailVerificationToken", EmailVerificationTokenSchema);

export default EmailVerificationToken;
