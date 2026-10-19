import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { ContractReport as ContractReportJSON } from "@/lib/gemini";

export const TEMPORARY_REPORT_TTL_MS = 24 * 60 * 60 * 1000;

export interface ContractReportRecord {
  userId?: Types.ObjectId | string | null;
  fileName: string;
  pageCount: number;
  pageCountEstimated?: boolean;
  analyzedPageCount?: number;
  fullScan?: boolean;
  fileType?: "pdf" | "docx";
  verifiedQuoteCount?: number;
  unverifiedQuoteCount?: number;
  score: number;
  reportJSON: ContractReportJSON;
  contractType?: string;
  jurisdiction?: string;
  /** Temporary guest/free records expire; null is reserved for consented, eligible vault records. */
  expireAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const ContractReportSchema = new Schema<ContractReportRecord>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    fileName: { type: String, required: true, trim: true, maxlength: 255 },
    pageCount: { type: Number, required: true, min: 1 },
    pageCountEstimated: { type: Boolean, default: false },
    analyzedPageCount: { type: Number, min: 1 },
    fullScan: { type: Boolean, default: false },
    fileType: { type: String, enum: ["pdf", "docx"], default: undefined },
    verifiedQuoteCount: { type: Number, min: 0, default: 0 },
    unverifiedQuoteCount: { type: Number, min: 0, default: 0 },
    score: { type: Number, required: true, min: 0, max: 100 },  
    reportJSON: { type: Schema.Types.Mixed, required: true },
    contractType: { type: String, trim: true, default: "" },
    jurisdiction: { type: String, trim: true, default: "" },
    expireAt: {
      type: Date,
      default: () => new Date(Date.now() + TEMPORARY_REPORT_TTL_MS),
    },
  },
  {
    timestamps: true,
    minimize: false,
    versionKey: false,
  },
);

ContractReportSchema.index(
  { expireAt: 1 },
  { expireAfterSeconds: 0, name: "contract_report_expire_at_ttl" },
);
ContractReportSchema.index(
  { userId: 1, createdAt: -1 },
  { name: "contract_report_user_history" },
);

const ContractReport =
  (mongoose.models.ContractReport as Model<ContractReportRecord> | undefined) ??
  mongoose.model<ContractReportRecord>("ContractReport", ContractReportSchema);

export default ContractReport;
