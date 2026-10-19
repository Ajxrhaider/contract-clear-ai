import { Types } from "mongoose";
import { NextResponse } from "next/server";
import { getCurrentUser, isVaultPlan } from "@/lib/api-auth";
import { errorResponse } from "@/lib/api-response";
import { connectToDatabase } from "@/lib/mongodb";
import ScanCreditGrant from "@/models/ScanCreditGrant";
import Team from "@/models/Team";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse("Sign in to view account details.", 401, "AUTHENTICATION_REQUIRED");
    await connectToDatabase();

    const now = new Date();
    const [credits, team] = await Promise.all([
      ScanCreditGrant.aggregate<{
        remaining: number;
        expiresAt: Date | null;
      }>([
        { $match: { userId: new Types.ObjectId(String(user._id)), creditsRemaining: { $gt: 0 }, expiresAt: { $gt: now } } },
        { $group: { _id: null, remaining: { $sum: "$creditsRemaining" }, expiresAt: { $min: "$expiresAt" } } },
      ]).exec(),
      user.teamId ? Team.findById(user.teamId).lean().exec() : Promise.resolve(null),
    ]);

    const vaultAvailable = process.env.CONTRACT_VAULT_ENABLED === "true" && isVaultPlan(user.plan);
    const creditSummary = credits[0] ?? { remaining: 0, expiresAt: null };
    return NextResponse.json(
      {
        user: {
          id: String(user._id),
          name: user.name ?? null,
          email: user.email ?? null,
          plan: user.plan,
          scanQuota: user.scanQuota,
          scansUsed: user.scansUsed,
          quotaResetsAt: user.quotaResetsAt?.toISOString() ?? null,
          planExpiresAt: user.planExpiresAt?.toISOString() ?? null,
          billingProvider: user.billingProvider ?? null,
          billingProductKey: user.billingProductKey ?? null,
          billingInterval: user.billingInterval ?? null,
          billingRenewalStatus: user.billingRenewalStatus,
          cancelAtPeriodEnd: user.cancelAtPeriodEnd,
          canCancelPersonalSubscription: Boolean(user.paddleSubscriptionId || user.paystackSubscriptionCode),
          scanCreditsRemaining: creditSummary.remaining,
          scanCreditExpiresAt: creditSummary.expiresAt?.toISOString() ?? null,
          teamId: user.teamId ? String(user.teamId) : null,
          teamRole: user.teamRole ?? null,
          team: team ? {
            id: String(team._id),
            name: team.name,
            seatCount: team.seatCount,
            scanQuota: team.scanQuota,
            scansUsed: team.scansUsed,
            quotaResetsAt: team.quotaResetsAt?.toISOString() ?? null,
            planExpiresAt: team.planExpiresAt?.toISOString() ?? null,
            status: team.status,
          } : null,
          contractVaultEnabled: user.contractVaultEnabled,
          contractVaultConsentAt: user.contractVaultConsentAt?.toISOString() ?? null,
          contractVaultConsentVersion: user.contractVaultConsentVersion ?? null,
          vaultAvailable,
          emailVerified: Boolean(user.emailVerified),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return errorResponse("Account details are temporarily unavailable.", 503, "ACCOUNT_UNAVAILABLE");
  }
}
