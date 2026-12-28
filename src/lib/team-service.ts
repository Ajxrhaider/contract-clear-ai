import { createHash, randomBytes } from "node:crypto";
import mongoose, { Types, type HydratedDocument } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { EmailDeliveryError, sendTeamInvitationEmail } from "@/lib/email";
import Team, { type TeamRecord } from "@/models/Team";
import TeamInvitation from "@/models/TeamInvitation";
import User from "@/models/User";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class TeamServiceError extends Error {
  constructor(message: string, public readonly statusCode = 400, public readonly code = "TEAM_REQUEST_FAILED") {
    super(message);
    this.name = "TeamServiceError";
  }
}

export function hashTeamInvitationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

async function releaseReservedSeat(teamId: Types.ObjectId): Promise<void> {
  await Team.updateOne(
    { _id: teamId, reservedSeats: { $gt: 0 }, seatsTaken: { $gt: 0 } },
    { $inc: { reservedSeats: -1, seatsTaken: -1 } },
  ).exec();
}

export async function expireTeamInvitations(teamId: Types.ObjectId): Promise<void> {
  await connectToDatabase();
  const expired = await TeamInvitation.find({
    teamId,
    status: "pending",
    expiresAt: { $lte: new Date() },
  }).select("_id").lean().exec();
  for (const invitation of expired) {
    const updated = await TeamInvitation.findOneAndUpdate(
      { _id: invitation._id, status: "pending", expiresAt: { $lte: new Date() } },
      { $set: { status: "expired" } },
      { returnDocument: "after" },
    ).exec();
    if (updated) await releaseReservedSeat(teamId);
  }
}

export function isTeamOwner(team: TeamRecord & { _id: Types.ObjectId }, userId: Types.ObjectId): boolean {
  return String(team.ownerId) === String(userId);
}

export async function createTeamInvitation(input: {
  team: HydratedDocument<TeamRecord>;
  inviterId: Types.ObjectId;
  inviterName: string;
  email: string;
}): Promise<{ id: string; email: string; expiresAt: Date }> {
  await connectToDatabase();
  await expireTeamInvitations(input.team._id);
  const email = input.email.trim().toLowerCase();
  if (input.team.status !== "active" || input.team.planExpiresAt.getTime() <= Date.now()) {
    throw new TeamServiceError("This team subscription is not active for new invitations.", 409, "TEAM_NOT_ACTIVE");
  }
  if (input.team.cancelAtPeriodEnd || input.team.billingRenewalStatus !== "active") {
    throw new TeamServiceError("New invitations are paused while this team plan is scheduled to end.", 409, "TEAM_RENEWAL_STOPPED");
  }

  const existingUser = await User.findOne({ email }).select("_id teamId").lean().exec();
  if (existingUser) {
    if (String(existingUser._id) === String(input.team.ownerId)) {
      throw new TeamServiceError("The team owner is already a member.", 409, "ALREADY_A_TEAM_MEMBER");
    }
    if (existingUser.teamId && String(existingUser.teamId) === String(input.team._id)) {
      throw new TeamServiceError("This account is already a member of the team.", 409, "ALREADY_A_TEAM_MEMBER");
    }
    if (existingUser.teamId) {
      throw new TeamServiceError("This account is already part of another team.", 409, "MEMBER_HAS_TEAM");
    }
    if (input.team.memberIds.some((memberId) => String(memberId) === String(existingUser._id))) {
      throw new TeamServiceError("This account is already listed as a team member.", 409, "ALREADY_A_TEAM_MEMBER");
    }
  }

  const duplicate = await TeamInvitation.findOne({ teamId: input.team._id, email, status: "pending", expiresAt: { $gt: new Date() } }).lean().exec();
  if (duplicate) throw new TeamServiceError("An invitation to this email is already pending.", 409, "INVITATION_ALREADY_PENDING");

  const reserved = await Team.findOneAndUpdate(
    {
      _id: input.team._id,
      status: "active",
      planExpiresAt: { $gt: new Date() },
      cancelAtPeriodEnd: false,
      billingRenewalStatus: "active",
      $expr: { $lt: ["$seatsTaken", "$seatCount"] },
    },
    { $inc: { seatsTaken: 1, reservedSeats: 1 } },
    { returnDocument: "after" },
  ).exec();
  if (!reserved) throw new TeamServiceError("All paid team seats are currently assigned or reserved.", 409, "TEAM_SEATS_FULL");

  const rawToken = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  let invitation;
  try {
    invitation = await TeamInvitation.create({
      teamId: input.team._id,
      email,
      inviterId: input.inviterId,
      tokenHash: hashTeamInvitationToken(rawToken),
      status: "pending",
      expiresAt,
    });
    await sendTeamInvitationEmail({
      to: email,
      teamName: input.team.name,
      inviterName: input.inviterName,
      rawToken,
    });
  } catch (error) {
    if (invitation) {
      await TeamInvitation.updateOne({ _id: invitation._id, status: "pending" }, { $set: { status: "revoked" } }).exec();
    }
    await releaseReservedSeat(input.team._id);
    if (error instanceof EmailDeliveryError) throw new TeamServiceError(error.message, error.statusCode, "INVITATION_EMAIL_FAILED");
    if ((error as { code?: number }).code === 11000) {
      throw new TeamServiceError("An invitation to this email is already pending.", 409, "INVITATION_ALREADY_PENDING");
    }
    throw error;
  }
  return { id: String(invitation._id), email, expiresAt };
}

export async function revokeTeamInvitation(input: {
  teamId: Types.ObjectId;
  invitationId: string;
}): Promise<boolean> {
  if (!Types.ObjectId.isValid(input.invitationId)) throw new TeamServiceError("The invitation ID is invalid.", 400, "INVALID_INVITATION_ID");
  const invitation = await TeamInvitation.findOneAndUpdate(
    { _id: new Types.ObjectId(input.invitationId), teamId: input.teamId, status: "pending" },
    { $set: { status: "revoked" } },
    { returnDocument: "after" },
  ).exec();
  if (!invitation) return false;
  await releaseReservedSeat(input.teamId);
  return true;
}

export async function removeTeamMember(input: {
  team: HydratedDocument<TeamRecord>;
  memberId: string;
  actorId: Types.ObjectId;
}): Promise<void> {
  if (!Types.ObjectId.isValid(input.memberId)) throw new TeamServiceError("The member ID is invalid.", 400, "INVALID_MEMBER_ID");
  if (!isTeamOwner(input.team, input.actorId)) throw new TeamServiceError("Only the team owner can remove members.", 403, "TEAM_OWNER_REQUIRED");
  const memberId = new Types.ObjectId(input.memberId);
  if (String(memberId) === String(input.team.ownerId)) throw new TeamServiceError("The owner cannot remove their own seat.", 409, "OWNER_CANNOT_BE_REMOVED");

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const currentTeam = await Team.findOne({ _id: input.team._id, ownerId: input.actorId }).session(session).exec();
      if (!currentTeam) throw new TeamServiceError("Only the team owner can remove members.", 403, "TEAM_OWNER_REQUIRED");
      const removed = await Team.updateOne(
        { _id: currentTeam._id, ownerId: input.actorId, memberIds: memberId, seatsTaken: { $gt: 1 } },
        { $pull: { memberIds: memberId }, $inc: { seatsTaken: -1 } },
        { session },
      ).exec();
      if (removed.modifiedCount !== 1) throw new TeamServiceError("That account is not an active member of this team.", 404, "TEAM_MEMBER_NOT_FOUND");
      const detached = await User.updateOne(
        { _id: memberId, teamId: currentTeam._id },
        { $unset: { teamId: "", teamRole: "" } },
        { session },
      ).exec();
      if (detached.modifiedCount !== 1) throw new TeamServiceError("The member account is no longer linked to this team.", 409, "TEAM_MEMBERSHIP_CHANGED");
    });
  } finally {
    await session.endSession();
  }
}

export async function acceptTeamInvitation(input: {
  rawToken: string;
  userId: Types.ObjectId;
  userEmail: string;
}): Promise<{ teamId: string; teamName: string }> {
  await connectToDatabase();
  const tokenHash = hashTeamInvitationToken(input.rawToken.trim());
  const invitation = await TeamInvitation.findOne({ tokenHash, status: "pending" }).exec();
  if (!invitation) throw new TeamServiceError("This team invitation is invalid or has already been used.", 404, "INVITATION_NOT_FOUND");
  if (invitation.expiresAt.getTime() <= Date.now()) {
    const expired = await TeamInvitation.findOneAndUpdate(
      { _id: invitation._id, status: "pending", expiresAt: { $lte: new Date() } },
      { $set: { status: "expired" } },
      { returnDocument: "after" },
    ).exec();
    if (expired) await releaseReservedSeat(invitation.teamId);
    throw new TeamServiceError("This team invitation has expired. Ask the owner to send a new one.", 410, "INVITATION_EXPIRED");
  }
  if (invitation.email.toLowerCase() !== input.userEmail.trim().toLowerCase()) {
    throw new TeamServiceError("Sign in with the email address that received this invitation.", 403, "INVITATION_EMAIL_MISMATCH");
  }

  let teamName = "";
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const currentInvitation = await TeamInvitation.findOne({
        _id: invitation._id,
        status: "pending",
        expiresAt: { $gt: new Date() },
      }).session(session).exec();
      if (!currentInvitation) throw new TeamServiceError("This team invitation is no longer available.", 409, "INVITATION_UNAVAILABLE");
      const team = await Team.findById(currentInvitation.teamId).session(session).exec();
      if (!team || !["active", "canceling"].includes(team.status) || team.planExpiresAt.getTime() <= Date.now()) {
        throw new TeamServiceError("This team plan is no longer active.", 410, "TEAM_NOT_ACTIVE");
      }
      const member = await User.findById(input.userId).session(session).exec();
      if (!member || member.email?.toLowerCase() !== currentInvitation.email.toLowerCase()) {
        throw new TeamServiceError("Sign in with the invited email address.", 403, "INVITATION_EMAIL_MISMATCH");
      }
      if (member.teamId && String(member.teamId) !== String(team._id)) {
        throw new TeamServiceError("Leave your current team before accepting another team invitation.", 409, "MEMBER_HAS_TEAM");
      }
      if (String(member.teamId) === String(team._id)) {
        teamName = team.name;
        await TeamInvitation.updateOne({ _id: currentInvitation._id, status: "pending" }, { $set: { status: "accepted", acceptedBy: member._id } }, { session }).exec();
        await Team.updateOne({ _id: team._id, reservedSeats: { $gt: 0 } }, { $inc: { reservedSeats: -1 } }, { session }).exec();
        return;
      }

      const userUpdate = await User.updateOne(
        { _id: member._id, $or: [{ teamId: null }, { teamId: { $exists: false } }] },
        { $set: { teamId: team._id, teamRole: "member" } },
        { session },
      ).exec();
      if (userUpdate.modifiedCount !== 1) throw new TeamServiceError("This account joined another team before the invitation was accepted.", 409, "MEMBER_HAS_TEAM");

      const teamUpdate = await Team.updateOne(
        { _id: team._id, reservedSeats: { $gt: 0 }, memberIds: { $ne: member._id } },
        { $addToSet: { memberIds: member._id }, $inc: { reservedSeats: -1 } },
        { session },
      ).exec();
      if (teamUpdate.modifiedCount !== 1) throw new TeamServiceError("The reserved team seat is no longer available.", 409, "TEAM_SEAT_NOT_RESERVED");

      const invitationUpdate = await TeamInvitation.updateOne(
        { _id: currentInvitation._id, status: "pending" },
        { $set: { status: "accepted", acceptedBy: member._id } },
        { session },
      ).exec();
      if (invitationUpdate.modifiedCount !== 1) throw new TeamServiceError("This invitation has already been used.", 409, "INVITATION_UNAVAILABLE");
      teamName = team.name;
    });
  } finally {
    await session.endSession();
  }
  return { teamId: String(invitation.teamId), teamName };
}
