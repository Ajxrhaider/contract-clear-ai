import mongoose, { Schema, type Model, type Types } from "mongoose";

export type TeamInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export interface TeamInvitationRecord {
  teamId: Types.ObjectId;
  email: string;
  inviterId: Types.ObjectId;
  tokenHash: string;
  status: TeamInvitationStatus;
  expiresAt: Date;
  acceptedBy?: Types.ObjectId | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const TeamInvitationSchema = new Schema<TeamInvitationRecord>(
  {
    teamId: { type: Schema.Types.ObjectId, ref: "Team", required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    inviterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true, trim: true },
    status: { type: String, enum: ["pending", "accepted", "revoked", "expired"], required: true, default: "pending" },
    expiresAt: { type: Date, required: true },
    acceptedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false },
);

TeamInvitationSchema.index({ tokenHash: 1 }, { unique: true, name: "team_invitation_token_unique" });
TeamInvitationSchema.index(
  { teamId: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: "pending" }, name: "team_invitation_pending_email_unique" },
);
TeamInvitationSchema.index({ expiresAt: 1, status: 1 }, { name: "team_invitation_expiry_status" });

const TeamInvitation =
  (mongoose.models.TeamInvitation as Model<TeamInvitationRecord> | undefined) ??
  mongoose.model<TeamInvitationRecord>("TeamInvitation", TeamInvitationSchema);

export default TeamInvitation;
