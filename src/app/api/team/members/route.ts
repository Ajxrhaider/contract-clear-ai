import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import { isTeamOwner, removeTeamMember, TeamServiceError } from "@/lib/team-service";
import Team from "@/models/Team";

export const runtime = "nodejs";

const RemoveSchema = z.object({ memberId: z.string().regex(/^[a-f\d]{24}$/i) });

export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to manage team members.", 401, "AUTHENTICATION_REQUIRED");
    if (!user.teamId) return errorResponse("No team is associated with this account.", 404, "TEAM_NOT_FOUND");
    await connectToDatabase();
    const team = await Team.findById(user.teamId).exec();
    if (!team) return errorResponse("The team could not be found.", 404, "TEAM_NOT_FOUND");
    if (!isTeamOwner(team, user._id)) return errorResponse("Only the team owner can remove members.", 403, "TEAM_OWNER_REQUIRED");
    let body: unknown;
    try { body = await request.json(); } catch { return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON"); }
    const parsed = RemoveSchema.safeParse(body);
    if (!parsed.success) return errorResponse("A valid member ID is required.", 400, "INVALID_MEMBER_ID");
    await removeTeamMember({ team, memberId: parsed.data.memberId, actorId: user._id });
    return successResponse({ removed: true });
  } catch (error) {
    if (error instanceof TeamServiceError) return errorResponse(error.message, error.statusCode, error.code);
    console.error("[ContractClear AI] Team member removal failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The team member could not be removed.", 503, "TEAM_MEMBER_REMOVE_FAILED");
  }
}
