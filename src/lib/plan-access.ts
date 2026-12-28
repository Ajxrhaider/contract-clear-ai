import type { Types } from "mongoose";
import { getQuotaPeriodEnd, PLAN_ENTITLEMENTS } from "@/lib/billing-catalog";
import { connectToDatabase } from "@/lib/mongodb";
import ScanCreditGrant from "@/models/ScanCreditGrant";
import Team from "@/models/Team";
import User, { type UserPlan } from "@/models/User";

const QUOTA_PLANS: UserPlan[] = ["basic", "standard", "plus", "pro", "lifetime"];

export type PlanScanReservation =
  | { kind: "user"; userId: Types.ObjectId; plan: UserPlan; quotaResetsAt: Date | null }
  | { kind: "team"; teamId: Types.ObjectId; quotaResetsAt: Date | null }
  | { kind: "credit"; userId: Types.ObjectId; grantId: Types.ObjectId };

function nextMonthlyBoundary(current: Date, now: Date): Date {
  let next = current;
  let steps = 0;
  while (next.getTime() <= now.getTime() && steps < 240) {
    next = getQuotaPeriodEnd("subscription", next);
    steps += 1;
  }
  return next.getTime() > now.getTime() ? next : getQuotaPeriodEnd("subscription", now);
}

async function ensureUserQuotaPeriod(user: {
  _id: Types.ObjectId;
  plan: UserPlan;
  quotaResetsAt?: Date | null;
}): Promise<void> {
  const now = new Date();
  if (user.quotaResetsAt && user.quotaResetsAt.getTime() > now.getTime()) return;
  const nextReset = user.quotaResetsAt
    ? nextMonthlyBoundary(user.quotaResetsAt, now)
    : getQuotaPeriodEnd(user.plan, now);
  await User.updateOne(
    {
      _id: user._id,
      plan: { $in: QUOTA_PLANS },
      ...(user.quotaResetsAt ? { quotaResetsAt: { $lte: now } } : { quotaResetsAt: null }),
    },
    { $set: { scansUsed: 0, quotaResetsAt: nextReset } },
  ).exec();
}

async function reserveTeamScan(teamId: Types.ObjectId, userId: Types.ObjectId): Promise<PlanScanReservation | null> {
  const team = await Team.findOne({ _id: teamId, memberIds: userId }).exec();
  const now = new Date();
  if (!team || !["active", "canceling"].includes(team.status) || team.planExpiresAt.getTime() <= now.getTime()) return null;

  if (!team.quotaResetsAt || team.quotaResetsAt.getTime() <= now.getTime()) {
    const nextReset = team.quotaResetsAt
      ? nextMonthlyBoundary(team.quotaResetsAt, now)
      : getQuotaPeriodEnd("subscription", now);
    await Team.updateOne(
      { _id: team._id, status: { $in: ["active", "canceling"] }, quotaResetsAt: team.quotaResetsAt ?? null },
      { $set: { scansUsed: 0, quotaResetsAt: nextReset } },
    ).exec();
  }

  const updated = await Team.findOneAndUpdate(
    {
      _id: team._id,
      memberIds: userId,
      status: { $in: ["active", "canceling"] },
      planExpiresAt: { $gt: new Date() },
      $expr: { $lt: ["$scansUsed", "$scanQuota"] },
    },
    { $inc: { scansUsed: 1 } },
    { returnDocument: "after" },
  ).exec();
  return updated ? { kind: "team", teamId: updated._id, quotaResetsAt: updated.quotaResetsAt ?? null } : null;
}

export function buildQuotaRollbackFilter(input: {
  documentId: Types.ObjectId;
  originalQuotaResetAt: Date | null;
}): Record<string, unknown> {
  return {
    _id: input.documentId,
    scansUsed: { $gt: 0 },
    quotaResetsAt: input.originalQuotaResetAt,
  };
}

async function reserveCredit(userId: Types.ObjectId): Promise<PlanScanReservation | null> {
  const now = new Date();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const candidate = await ScanCreditGrant.findOne({
      userId,
      creditsRemaining: { $gt: 0 },
      expiresAt: { $gt: now },
    }).sort({ expiresAt: 1, createdAt: 1 }).exec();
    if (!candidate) return null;
    const consumed = await ScanCreditGrant.findOneAndUpdate(
      { _id: candidate._id, creditsRemaining: { $gt: 0 }, expiresAt: { $gt: now } },
      { $inc: { creditsRemaining: -1 } },
      { returnDocument: "after" },
    ).exec();
    if (consumed) return { kind: "credit", userId, grantId: consumed._id };
  }
  return null;
}

/** Reserve one full-document scan from team quota, personal quota, or the oldest unexpired credit. */
export async function reservePlanScan(user: {
  _id: Types.ObjectId;
  plan: UserPlan;
  scanQuota: number;
  scansUsed: number;
  quotaResetsAt?: Date | null;
  planExpiresAt?: Date | null;
  teamId?: Types.ObjectId | null;
}): Promise<PlanScanReservation | null> {
  await connectToDatabase();

  if (user.teamId) {
    const teamReservation = await reserveTeamScan(user.teamId, user._id);
    if (teamReservation) return teamReservation;
  }

  if (QUOTA_PLANS.includes(user.plan)) {
    await ensureUserQuotaPeriod(user);
    const now = new Date();
    const reserved = await User.findOneAndUpdate(
      {
        _id: user._id,
        plan: user.plan,
        $or: [{ planExpiresAt: null }, { planExpiresAt: { $gt: now } }],
        $expr: { $lt: ["$scansUsed", "$scanQuota"] },
      },
      { $inc: { scansUsed: 1 } },
      { returnDocument: "after" },
    ).exec();
    if (reserved) return { kind: "user", userId: reserved._id, plan: reserved.plan, quotaResetsAt: reserved.quotaResetsAt ?? null };
  }

  return reserveCredit(user._id);
}

/** Return an unused reservation after parsing, provider, or persistence failure. */
export async function releasePlanScan(reservation: PlanScanReservation | null): Promise<void> {
  if (!reservation) return;
  await connectToDatabase();

  if (reservation.kind === "user") {
    await User.updateOne(
      buildQuotaRollbackFilter({ documentId: reservation.userId, originalQuotaResetAt: reservation.quotaResetsAt }),
      { $inc: { scansUsed: -1 } },
    ).exec();
    return;
  }
  if (reservation.kind === "team") {
    await Team.updateOne(
      buildQuotaRollbackFilter({ documentId: reservation.teamId, originalQuotaResetAt: reservation.quotaResetsAt }),
      { $inc: { scansUsed: -1 } },
    ).exec();
    return;
  }
  await ScanCreditGrant.updateOne(
    { _id: reservation.grantId, expiresAt: { $gt: new Date() } },
    { $inc: { creditsRemaining: 1 } },
  ).exec();
}

export function getMonthlyScanLimit(plan: UserPlan): number {
  return PLAN_ENTITLEMENTS[plan as keyof typeof PLAN_ENTITLEMENTS]?.scanQuota ?? 0;
}
