import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/api-auth";
import { cancelOwnedTeamSubscription, cancelPersonalSubscription } from "@/lib/billing-cancellation";
import { errorResponse, successResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import { PaystackServiceError } from "@/lib/paystack";
import Team from "@/models/Team";
import User from "@/models/User";

export const runtime = "nodejs";

const CancelSchema = z.object({ scope: z.enum(["personal", "team"]) });

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to manage subscription renewal.", 401, "AUTHENTICATION_REQUIRED");
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse("A valid JSON request body is required.", 400, "INVALID_JSON");
    }
    const parsed = CancelSchema.safeParse(body);
    if (!parsed.success) return errorResponse("Choose a valid subscription to manage.", 400, "INVALID_CANCEL_REQUEST");
    await connectToDatabase();

    if (parsed.data.scope === "personal") {
      const freshUser = await User.findById(user._id).exec();
      if (!freshUser) return errorResponse("Account details could not be loaded.", 404, "ACCOUNT_NOT_FOUND");
      const result = await cancelPersonalSubscription(freshUser);
      return successResponse({
        scope: "personal",
        provider: result.provider,
        periodEnd: result.periodEnd?.toISOString() ?? freshUser.planExpiresAt?.toISOString() ?? null,
        alreadyCanceled: result.alreadyCanceled,
        message: "Renewal has been scheduled to stop. Your access remains available through the paid-through period.",
      });
    }

    const team = user.teamId ? await Team.findById(user.teamId).exec() : null;
    if (!team || String(team.ownerId) !== String(user._id)) {
      return errorResponse("Only the team owner can stop team-plan renewal.", 403, "TEAM_OWNER_REQUIRED");
    }
    const result = await cancelOwnedTeamSubscription(team);
    return successResponse({
      scope: "team",
      provider: result.provider,
      periodEnd: result.periodEnd?.toISOString() ?? team.planExpiresAt.toISOString(),
      alreadyCanceled: result.alreadyCanceled,
      message: "Team renewal has been scheduled to stop. Seats and shared scans remain active through the paid-through period.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Subscription renewal could not be stopped.";
    if (error instanceof PaystackServiceError) {
      return errorResponse(error.message, error.statusCode, "SUBSCRIPTION_CANCELLATION_FAILED");
    }
    if (/No active recurring subscription/.test(message)) {
      return errorResponse(message, 409, "NO_ACTIVE_SUBSCRIPTION");
    }
    console.error("[ContractClear AI] Subscription cancellation failed:", error instanceof Error ? error.name : "unknown error");
    return errorResponse("Subscription renewal could not be stopped right now. Try again or contact support.", 502, "SUBSCRIPTION_CANCELLATION_FAILED");
  }
}
