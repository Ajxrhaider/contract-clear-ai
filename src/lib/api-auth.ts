import { Types } from "mongoose";
import { auth } from "@/auth";
import { planHasFeature, type PlanFeature } from "@/lib/billing-catalog";
import { connectToDatabase } from "@/lib/mongodb";
import User from "@/models/User";
import Team from "@/models/Team";
import TeamInvitation from "@/models/TeamInvitation";
import ContractReport, { TEMPORARY_REPORT_TTL_MS } from "@/models/ContractReport";

const EXPIRABLE_USER_PLANS = ["guest", "basic", "standard", "plus", "pro"] as const;

async function expireTeamMemberships(teamId: Types.ObjectId, now: Date): Promise<void> {
  const team = await Team.findById(teamId).exec();
  if (!team) {
    await User.updateMany({ teamId }, { $unset: { teamId: "", teamRole: "" } }).exec();
    return;
  }
  if (team.status !== "expired" && team.planExpiresAt.getTime() > now.getTime()) return;
  if (team.status !== "expired") {
    await Team.updateOne(
      { _id: team._id, status: { $ne: "expired" }, planExpiresAt: { $lte: now } },
      { $set: { status: "expired", billingRenewalStatus: "canceled", cancelAtPeriodEnd: false, seatsTaken: 0, reservedSeats: 0 } },
    ).exec();
    await TeamInvitation.updateMany({ teamId: team._id, status: "pending" }, { $set: { status: "expired" } }).exec();
  }
  await User.updateMany({ teamId: team._id }, { $unset: { teamId: "", teamRole: "" } }).exec();
}

export async function getCurrentUser() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !Types.ObjectId.isValid(userId)) return null;

  await connectToDatabase();
  let user = await User.findById(userId).exec();
  if (!user) return null;

  const now = new Date();
  if (
    (EXPIRABLE_USER_PLANS as readonly string[]).includes(user.plan) &&
    user.planExpiresAt &&
    user.planExpiresAt.getTime() <= now.getTime()
  ) {
    const downgrade = await User.updateOne(
      {
        _id: user._id,
        plan: { $in: EXPIRABLE_USER_PLANS },
        planExpiresAt: { $lte: now },
      },
      {
        $set: {
          plan: "free",
          scanQuota: -1,
          scansUsed: 0,
          quotaResetsAt: null,
          planExpiresAt: null,
          contractVaultEnabled: false,
          billingRenewalStatus: "canceled",
          cancelAtPeriodEnd: false,
        },
      },
    ).exec();
    if (downgrade.modifiedCount > 0) {
      await ContractReport.updateMany(
        { userId: user._id, expireAt: null },
        { $set: { expireAt: new Date(Date.now() + TEMPORARY_REPORT_TTL_MS) } },
      ).exec();
    }
    user = await User.findById(userId).exec();
  }

  if (user?.teamId) {
    await expireTeamMemberships(user.teamId, now);
    user = await User.findById(userId).exec();
  }

  if (user && !hasPlanFeature(user.plan, "vault")) {
    if (user.contractVaultEnabled) {
      await User.updateOne({ _id: user._id, contractVaultEnabled: true }, { $set: { contractVaultEnabled: false } }).exec();
    }
    await ContractReport.updateMany(
      { userId: user._id, expireAt: null },
      { $set: { expireAt: new Date(Date.now() + TEMPORARY_REPORT_TTL_MS) } },
    ).exec();
    user = await User.findById(userId).exec();
  } else if (user && !user.contractVaultEnabled) {
    await ContractReport.deleteMany({ userId: user._id, expireAt: null }).exec();
  }

  return user;
}

export function hasPlanFeature(plan: string | undefined | null, feature: PlanFeature): boolean {
  return planHasFeature(plan, feature);
}

export function isProOrLifetime(plan: string | undefined | null): boolean {
  return hasPlanFeature(plan, "groundedQna");
}

export function isComparisonPlan(plan: string | undefined | null): boolean {
  return hasPlanFeature(plan, "comparison");
}

export function isVaultPlan(plan: string | undefined | null): boolean {
  return hasPlanFeature(plan, "vault");
}

export function isPaidFullScanPlan(plan: string | undefined | null): boolean {
  return plan === "guest" || plan === "basic" || plan === "standard" || plan === "plus" || plan === "pro" || plan === "lifetime";
}
