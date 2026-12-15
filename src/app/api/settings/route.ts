import { newExtensionToken } from "@/lib/crypto";
import { handle, json } from "@/lib/api";
import { Usage } from "@/lib/models";
import { PLANS } from "@/lib/plans";
import { trySyncSchedules } from "@/lib/queue";
import { readWatchBoards, type WatchBoards } from "@/lib/mail-query";
import { settingsSchema } from "@/lib/schemas";
import { parseMailTimes } from "@/lib/schedule";
import { publicUser, requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const usage = await Usage.find({ userId: user._id }).sort({ createdAt: -1 }).limit(40).lean();
    return json({
      user: publicUser(user),
      plans: PLANS,
      schedule: user.mailTimes.map((time: string) => ({ time })),
      usage: usage.map((row) => ({
        id: String(row._id),
        task: row.task,
        model: row.model,
        credits: row.credits,
        costUsd: row.costUsd,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        cachedTokens: row.cachedTokens,
        ok: row.ok,
        createdAt: row.createdAt,
      })),
    });
  });
}

export async function PATCH(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = settingsSchema.parse(await request.json());
    if (body.timezone) user.timezone = body.timezone;
    if (body.digestEmail !== undefined) user.digestEmail = body.digestEmail;
    if (body.daakiyaCanSend !== undefined) user.daakiyaCanSend = body.daakiyaCanSend;
    if (body.watchBoards) {
      const next: WatchBoards = readWatchBoards({ ...(user.watchBoards ?? {}), ...body.watchBoards });
      user.watchBoards = next;
      user.markModified("watchBoards");
    }
    if (body.mailTimes) user.mailTimes = parseMailTimes(body.mailTimes);
    await user.save();
    const { User } = await import("@/lib/models");
    const current = (await User.findById(user._id)) ?? user;
    const schedule = await trySyncSchedules({
      userId: String(current._id),
      timezone: current.timezone,
      mailTimes: current.mailTimes,
    });
    return json({ user: publicUser(current), schedule });
  });
}

export async function POST() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const issued = newExtensionToken();
    user.extensionTokenHash = issued.hash;
    user.extensionTokenExpiresAt = issued.expiresAt;
    await user.save();
    return json({
      token: issued.token,
      expiresAt: issued.expiresAt.toISOString(),
      message: "Copy this token into the extension. It is shown only once and expires in 30 days.",
    });
  });
}
