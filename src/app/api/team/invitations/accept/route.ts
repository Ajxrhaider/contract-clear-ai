import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { errorResponse, successResponse } from "@/lib/api-response";
import { acceptTeamInvitation, TeamServiceError } from "@/lib/team-service";

export const runtime = "nodejs";

const AcceptSchema = z.object({ token: z.string().trim().regex(/^[a-f\d]{64}$/i) });

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to accept this team invitation.", 401, "AUTHENTICATION_REQUIRED");
    let body: unknown;
    try { body = await request.json(); } catch { return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON"); }
    const parsed = AcceptSchema.safeParse(body);
    if (!parsed.success) return errorResponse("The team invitation token is invalid.", 400, "INVALID_INVITATION_TOKEN");
    if (!user.email) return errorResponse("An email address is required to accept a team invitation.", 400, "EMAIL_REQUIRED");
    const result = await acceptTeamInvitation({ rawToken: parsed.data.token, userId: user._id, userEmail: user.email });
    return successResponse({ ...result, accepted: true });
  } catch (error) {
    if (error instanceof TeamServiceError) return errorResponse(error.message, error.statusCode, error.code);
    console.error("[ContractClear AI] Team invitation acceptance failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("The team invitation could not be accepted. Try again later.", 503, "INVITATION_ACCEPT_FAILED");
  }
}
