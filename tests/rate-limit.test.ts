import assert from "node:assert/strict";
import test from "node:test";
import { acquireLlmSlot, consumeRateLimit, RateLimitError } from "../src/lib/rate-limit";

type FakeRedis = {
  incr: (key: string) => Promise<number>;
  expire: (key: string, seconds: number) => Promise<number>;
  decr: (key: string) => Promise<number>;
};

const slot = globalThis as { jobpilotRateRedis?: FakeRedis };

function setClient(client: FakeRedis | undefined) {
  if (client) slot.jobpilotRateRedis = client;
  else delete slot.jobpilotRateRedis;
}

test("chat limits skip when Redis is missing or the command throws", async () => {
  const previous = process.env.REDIS_URL;
  const warns: unknown[] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warns.push(args);
  };
  try {
    delete process.env.REDIS_URL;
    setClient(undefined);
    await consumeRateLimit("user", "mail-chat", 20);
    const release = await acquireLlmSlot("user");
    await release();

    process.env.REDIS_URL = "redis://127.0.0.1:6399";
    let calls = 0;
    setClient({
      incr: async () => {
        calls += 1;
        throw new Error("connect ECONNREFUSED");
      },
      expire: async () => 1,
      decr: async () => 1,
    });
    await consumeRateLimit("user", "mail-chat", 20);
    await consumeRateLimit("user", "mail-chat", 20);
    const skipped = await acquireLlmSlot("user");
    await skipped();
    assert.ok(calls >= 2);
    assert.equal(warns.length, 1);

    setClient({
      incr: async () => 21,
      expire: async () => 1,
      decr: async () => 1,
    });
    await assert.rejects(() => consumeRateLimit("user", "mail-chat", 20), RateLimitError);
    await assert.rejects(() => acquireLlmSlot("user", 2), RateLimitError);
  } finally {
    console.warn = originalWarn;
    setClient(undefined);
    if (previous === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = previous;
  }
});
