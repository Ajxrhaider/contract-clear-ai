import type { Types } from "mongoose";
import { schedulePaddleCancellation } from "@/lib/paddle";
import { disablePaystackSubscription } from "@/lib/paystack";
import { connectToDatabase } from "@/lib/mongodb";
import Team, { type TeamRecord } from "@/models/Team";
import User, { type UserRecord } from "@/models/User";

function providerForPersonalSubscription(user: UserRecord): "paystack" | "paddle" | null {
  if (user.billingProvider === "paddle" && user.paddleSubscriptionId) return "paddle";
  if (user.billingProvider === "paystack" && user.paystackSubscriptionCode) return "paystack";
  if (user.paddleSubscriptionId) return "paddle";
  if (user.paystackSubscriptionCode) return "paystack";
  return null;
}

async function schedulePersonal(user: UserRecord & { _id: Types.ObjectId }): Promise<{ provider: "paystack" | "paddle"; periodEnd: Date | null }> {
  const provider = providerForPersonalSubscription(user);
  if (!provider) throw new Error("No active recurring subscription was found on this account.");
  if (provider === "paddle") {
    const result = await schedulePaddleCancellation(user.paddleSubscriptionId as string);
    await User.updateOne(
      { _id: user._id, paddleSubscriptionId: user.paddleSubscriptionId },
      {
        $set: {
          billingRenewalStatus: "canceling",
          cancelAtPeriodEnd: true,
          ...(user.plan !== "lifetime" && result.currentPeriodEnd ? { planExpiresAt: result.currentPeriodEnd } : {}),
        },
      },
    ).exec();
    return { provider, periodEnd: result.currentPeriodEnd };
  }

  await disablePaystackSubscription({
    subscriptionCode: user.paystackSubscriptionCode as string,
    emailToken: user.paystackSubscriptionEmailToken,
  });
  await User.updateOne(
    { _id: user._id, paystackSubscriptionCode: user.paystackSubscriptionCode },
    { $set: { billingRenewalStatus: "canceling", cancelAtPeriodEnd: true } },
  ).exec();
  return { provider, periodEnd: user.planExpiresAt ?? null };
}

async function scheduleTeam(team: TeamRecord & { _id: Types.ObjectId }): Promise<{ provider: "paystack" | "paddle"; periodEnd: Date | null }> {
  if (team.billingProvider === "paddle" && team.paddleSubscriptionId) {
    const result = await schedulePaddleCancellation(team.paddleSubscriptionId);
    await Team.updateOne(
      { _id: team._id, paddleSubscriptionId: team.paddleSubscriptionId },
      {
        $set: {
          status: "canceling",
          billingRenewalStatus: "canceling",
          cancelAtPeriodEnd: true,
          ...(result.currentPeriodEnd ? { planExpiresAt: result.currentPeriodEnd } : {}),
        },
      },
    ).exec();
    return { provider: "paddle", periodEnd: result.currentPeriodEnd };
  }
  if (team.billingProvider === "paystack" && team.paystackSubscriptionCode) {
    await disablePaystackSubscription({
      subscriptionCode: team.paystackSubscriptionCode,
      emailToken: team.paystackSubscriptionEmailToken,
    });
    await Team.updateOne(
      { _id: team._id, paystackSubscriptionCode: team.paystackSubscriptionCode },
      { $set: { status: "canceling", billingRenewalStatus: "canceling", cancelAtPeriodEnd: true } },
    ).exec();
    return { provider: "paystack", periodEnd: team.planExpiresAt };
  }
  throw new Error("No active recurring subscription was found for this team.");
}

export async function cancelPersonalSubscription(user: UserRecord & { _id: Types.ObjectId }) {
  if (user.billingRenewalStatus === "canceling" || user.billingRenewalStatus === "canceled") {
    return { provider: user.billingProvider ?? "paystack", periodEnd: user.planExpiresAt ?? null, alreadyCanceled: true };
  }
  return { ...(await schedulePersonal(user)), alreadyCanceled: false };
}

export async function cancelOwnedTeamSubscription(team: TeamRecord & { _id: Types.ObjectId }) {
  if (team.billingRenewalStatus === "canceling" || team.billingRenewalStatus === "canceled") {
    return { provider: team.billingProvider, periodEnd: team.planExpiresAt, alreadyCanceled: true };
  }
  return { ...(await scheduleTeam(team)), alreadyCanceled: false };
}

/** Lifetime takes effect immediately; also stop the Pro subscription's next renewal when possible. */
export async function stopRenewalAfterLifetime(userId: Types.ObjectId): Promise<"scheduled" | "action_required" | "not_recurring"> {
  await connectToDatabase();
  const user = await User.findById(userId).exec();
  if (!user) return "action_required";
  const provider = providerForPersonalSubscription(user);
  if (!provider || user.billingRenewalStatus === "none" || user.billingRenewalStatus === "canceled") return "not_recurring";
  try {
    await schedulePersonal(user);
    return "scheduled";
  } catch {
    await User.updateOne(
      { _id: user._id },
      { $set: { billingRenewalStatus: "action_required", cancelAtPeriodEnd: false } },
    ).exec();
    return "action_required";
  }
}
