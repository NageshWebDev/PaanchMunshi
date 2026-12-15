import { Queue } from "bullmq";
import IORedis from "ioredis";
import { User } from "@/lib/models";
import { timeToCron } from "@/lib/schedule";

const globalForQueue = globalThis as unknown as {
  jobpilotQueue?: Queue;
};

export function getQueue() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set");
  if (!globalForQueue.jobpilotQueue) {
    const connection = new IORedis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      connectTimeout: 5000,
    });
    globalForQueue.jobpilotQueue = new Queue("jobpilot", { connection });
  }
  return globalForQueue.jobpilotQueue;
}

export function createWorkerConnection() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set");
  return new IORedis(url, { maxRetriesPerRequest: null, enableReadyCheck: false });
}

export async function syncUserSchedules(input: {
  userId: string;
  timezone: string;
  mailTimes: string[];
}) {
  const queue = getQueue();
  const prefix = `user:${input.userId}:`;
  const desired = new Set<string>();

  for (const time of input.mailTimes) {
    const id = `${prefix}mail:${time}`;
    desired.add(id);
    await queue.upsertJobScheduler(
      id,
      { pattern: timeToCron(time), tz: input.timezone },
      { name: "mail-check", data: { userId: input.userId } },
    );
  }

  const weeklyId = `${prefix}weekly`;
  desired.add(weeklyId);
  await queue.upsertJobScheduler(
    weeklyId,
    { pattern: "0 18 * * 0", tz: input.timezone },
    { name: "weekly-summary", data: { userId: input.userId } },
  );

  const followId = `${prefix}followup`;
  desired.add(followId);
  await queue.upsertJobScheduler(
    followId,
    { pattern: "15 9 * * *", tz: input.timezone },
    { name: "follow-up", data: { userId: input.userId } },
  );

  const user = await User.findById(input.userId).select("schedulerIds");
  const previous = user?.schedulerIds ?? [];
  for (const id of previous) {
    if (!desired.has(id)) await queue.removeJobScheduler(id);
  }
  await User.updateOne({ _id: input.userId }, { $set: { schedulerIds: [...desired] } });
}

export async function trySyncSchedules(input: {
  userId: string;
  timezone: string;
  mailTimes: string[];
}) {
  if (!process.env.REDIS_URL) return { ok: false as const, reason: "Redis is not configured." };
  try {
    await Promise.race([
      syncUserSchedules(input),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis timed out")), 5000);
      }),
    ]);
    return { ok: true as const };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Could not reach Redis.";
    return { ok: false as const, reason };
  }
}
