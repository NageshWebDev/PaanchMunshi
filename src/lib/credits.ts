import { APP_NAME } from "@/lib/brand";
import { User } from "@/lib/models";
import { PLANS, type PlanId } from "@/lib/plans";
import { addMonths } from "@/lib/schedule";

export class CreditsExhaustedError extends Error {
  readonly upgrade = true;

  constructor(
    readonly balance: number,
    readonly required: number,
    readonly plan: string,
  ) {
    super(
      `This action needs ${required} credits and you have ${balance} left on the ${plan} plan. Upgrade to keep the bots running.`,
    );
    this.name = "CreditsExhaustedError";
  }
}

export class SpendCapError extends Error {
  constructor() {
    super(`${APP_NAME} has reached its daily AI limit. Try again tomorrow.`);
    this.name = "SpendCapError";
  }
}

/** One conditional update. Does not read the user when the reset is not due. */
export async function refreshCreditsIfDue(userId: string, now = new Date()) {
  await User.findOneAndUpdate(
    { _id: userId, "credits.resetAt": { $lte: now } },
    [
      {
        $set: {
          "credits.balance": "$credits.monthlyAllowance",
          "credits.resetAt": addMonths(now, 1),
        },
      },
    ],
    { updatePipeline: true },
  );
}

export async function reserveCredits(userId: string, cost: number) {
  await refreshCreditsIfDue(userId);
  const user = await User.findOneAndUpdate(
    { _id: userId, "credits.balance": { $gte: cost } },
    { $inc: { "credits.balance": -cost } },
    { returnDocument: "after" },
  );
  if (!user) {
    const current = await User.findById(userId);
    throw new CreditsExhaustedError(
      current?.credits.balance ?? 0,
      cost,
      current?.plan ?? "free",
    );
  }
  return user;
}

export async function refundCredits(userId: string, cost: number) {
  if (cost <= 0) return;
  await User.updateOne({ _id: userId }, { $inc: { "credits.balance": cost } });
}

export async function applyPlan(userId: string, plan: PlanId) {
  const allowance = PLANS[plan].monthlyCredits;
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  user.plan = plan;
  user.credits.monthlyAllowance = allowance;
  user.credits.balance = allowance;
  user.credits.resetAt = addMonths(new Date(), 1);
  await user.save();
  return user;
}
