import IORedis from "ioredis";

export class RateLimitError extends Error {
  constructor(message = "Too many requests. Wait a minute and try again.") {
    super(message);
    this.name = "RateLimitError";
  }
}

const globalForLimit = globalThis as unknown as { jobpilotRateRedis?: IORedis };

let redisWarned = false;

function warnRedisOnce(error: unknown) {
  if (redisWarned) return;
  redisWarned = true;
  const message = error instanceof Error ? error.message : "Redis unavailable";
  console.warn(`Redis unavailable; skipping rate limit. ${message}`);
}

function redis() {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (!globalForLimit.jobpilotRateRedis) {
    const client = new IORedis(url, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      connectTimeout: 1000,
      lazyConnect: true,
    });
    client.on("error", (error) => warnRedisOnce(error));
    globalForLimit.jobpilotRateRedis = client;
  }
  return globalForLimit.jobpilotRateRedis;
}

export async function consumeRateLimit(userId: string, bucket: string, limit = 10, windowSec = 60) {
  const client = redis();
  if (!client) return;
  try {
    const key = `rl:${bucket}:${userId}`;
    const count = await client.incr(key);
    if (count === 1) await client.expire(key, windowSec);
    if (count > limit) throw new RateLimitError();
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    warnRedisOnce(error);
  }
}

export async function acquireLlmSlot(userId: string, max = 2) {
  const client = redis();
  if (!client) return async () => {};
  try {
    const key = `llm:${userId}`;
    const count = await client.incr(key);
    if (count === 1) await client.expire(key, 120);
    if (count > max) {
      try {
        await client.decr(key);
      } catch (error) {
        warnRedisOnce(error);
      }
      throw new RateLimitError("Two AI calls are already running. Wait for one to finish.");
    }
    return async () => {
      try {
        await client.decr(key);
      } catch (error) {
        warnRedisOnce(error);
      }
    };
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    warnRedisOnce(error);
    return async () => {};
  }
}
