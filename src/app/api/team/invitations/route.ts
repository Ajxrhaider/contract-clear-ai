import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rate-limit";
import { createTeamInvitation, expireTeamInvitations, isTeamOwner, revokeTeamInvitation, TeamServiceError } from "@/lib/team-service";
import Team from "@/models/Team";

export const runtime = "nodejs";

const InviteSchema = z.object({ email: z.string().trim().email().max(254) });
const RevokeSchema = z.object({ invitationId: z.string().regex(/^[a-f\d]{24}$/i) });

async function ownedTeam() {
  const user = await getCurrentUser();
  if (!user) return { error: errorResponse("Sign in to manage team invitations.", 401, "AUTHENTICATION_REQUIRED") };
  if (!user.teamId) return { error: errorResponse("No team is associated with this account.", 404, "TEAM_NOT_FOUND") };
  await connectToDatabase();
  const team = await Team.findById(user.teamId).exec();
  if (!team) return { error: errorResponse("The team could not be found.", 404, "TEAM_NOT_FOUND") };
  if (!isTeamOwner(team, user._id)) return { error: errorResponse("Only the team owner can manage invitations.", 403, "TEAM_OWNER_REQUIRED") };
  await expireTeamInvitations(team._id);
  return { user, team };
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const context = await ownedTeam();
    if (context.error) return context.error;
    const rateLimit = checkRateLimit(`team-invite:${String(context.user._id)}`, 12, 60 * 60 * 1000);
    if (!rateLimit.allowed) return errorResponse("Too many team invitations. Please wait before trying again.", 429, "RATE_LIMITED", { "Retry-After": String(rateLimit.retryAfterSeconds) });
    const length = Number(request.headers.get("content-length"));
    if (Number.isFinite(length) && length > 8_000) return errorResponse("Invitation request is too large.", 413, "REQUEST_TOO_LARGE");
    let body: unknown;
    try { body = await request.json(); } catch { return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON"); }
    const parsed = InviteSchema.safeParse(body);
    if (!parsed.success) return errorResponse("Enter a valid team-member email address.", 400, "INVALID_INVITATION");
    const invitation = await createTeamInvitation({
      team: context.team,
      inviterId: context.user._id,
      inviterName: context.user.name?.trim() || context.user.email || "Your team owner",
      email: parsed.data.email,
    });
    return successResponse({ invitation, message: "Invitation email sent." }, 201);
  } catch (error) {
    if (error instanceof TeamServiceError) return errorResponse(error.message, error.statusCode, error.code);
    console.error("[ContractClear AI] Team invitation failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The team invitation could not be sent. Try again later.", 503, "INVITATION_FAILED");
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const context = await ownedTeam();
    if (context.error) return context.error;
    let body: unknown;
    try { body = await request.json(); } catch { return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON"); }
    const parsed = RevokeSchema.safeParse(body);
    if (!parsed.success) return errorResponse("A valid invitation ID is required.", 400, "INVALID_INVITATION_ID");
    const revoked = await revokeTeamInvitation({ teamId: context.team._id, invitationId: parsed.data.invitationId });
    if (!revoked) return errorResponse("That invitation is no longer pending.", 404, "INVITATION_NOT_FOUND");
    return successResponse({ revoked: true });
  } catch (error) {
    if (error instanceof TeamServiceError) return errorResponse(error.message, error.statusCode, error.code);
    console.error("[ContractClear AI] Team invitation revocation failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The invitation could not be revoked.", 503, "INVITATION_REVOCATION_FAILED");
  }
}
