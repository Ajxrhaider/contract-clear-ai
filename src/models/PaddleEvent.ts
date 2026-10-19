import mongoose, { Schema, type Model } from "mongoose";

export type PaddleEventStatus = "received" | "processing" | "processed" | "failed";

export interface PaddleEventRecord {
  eventId: string;
  eventType: string;
  reference?: string | null;
  status: PaddleEventStatus;
  leaseUntil?: Date | null;
  processedAt?: Date | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const PaddleEventSchema = new Schema<PaddleEventRecord>(
  {
    eventId: { type: String, required: true, trim: true },
    eventType: { type: String, required: true, trim: true },
    reference: { type: String, trim: true, default: null },
    status: { type: String, enum: ["received", "processing", "processed", "failed"], required: true, default: "received" },
    leaseUntil: { type: Date, default: null },
    processedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

PaddleEventSchema.index({ eventId: 1 }, { unique: true, name: "paddle_event_id_unique" });
PaddleEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "paddle_event_ttl" });

const PaddleEvent =
  (mongoose.models.PaddleEvent as Model<PaddleEventRecord> | undefined) ??
  mongoose.model<PaddleEventRecord>("PaddleEvent", PaddleEventSchema);

export default PaddleEvent;
