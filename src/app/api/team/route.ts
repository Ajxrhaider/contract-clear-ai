import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import { expireTeamInvitations, isTeamOwner } from "@/lib/team-service";
import Team from "@/models/Team";
import TeamInvitation from "@/models/TeamInvitation";
import User from "@/models/User";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to view team details.", 401, "AUTHENTICATION_REQUIRED");
    await connectToDatabase();
    if (!user.teamId) return successResponse({ team: null });

    const team = await Team.findById(user.teamId).exec();
    if (!team || team.status === "expired" || team.planExpiresAt.getTime() <= Date.now()) {
      return successResponse({ team: null });
    }
    await expireTeamInvitations(team._id);
    const [members, invitations] = await Promise.all([
      User.find({ _id: { $in: team.memberIds } }).select("name email").lean().exec(),
      TeamInvitation.find({ teamId: team._id, status: "pending", expiresAt: { $gt: new Date() } })
        .select("_id email expiresAt createdAt")
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
    ]);

    return successResponse({
      team: {
        id: String(team._id),
        name: team.name,
        ownerId: String(team.ownerId),
        isOwner: isTeamOwner(team, user._id),
        members: members.map((member) => ({
          id: String(member._id),
          name: member.name ?? null,
          email: member.email ?? null,
          isOwner: String(member._id) === String(team.ownerId),
        })),
        invitations: invitations.map((invitation) => ({
          id: String(invitation._id),
          email: invitation.email,
          expiresAt: invitation.expiresAt.toISOString(),
        })),
        seatCount: team.seatCount,
        seatsTaken: team.seatsTaken,
        reservedSeats: team.reservedSeats,
        seatsRemaining: Math.max(0, team.seatCount - team.seatsTaken),
        scansPerSeatMonthly: team.scansPerSeatMonthly,
        scanQuota: team.scanQuota,
        scansUsed: team.scansUsed,
        quotaResetsAt: team.quotaResetsAt.toISOString(),
        planExpiresAt: team.planExpiresAt.toISOString(),
        status: team.status,
        billingProvider: team.billingProvider,
        billingRenewalStatus: team.billingRenewalStatus,
        cancelAtPeriodEnd: team.cancelAtPeriodEnd,
      },
    });
  } catch {
    return errorResponse("Team details are temporarily unavailable.", 503, "TEAM_UNAVAILABLE");
  }
}
