import type { DaakiyaChatResult } from "@/lib/daakiya-reply";

type CacheEntry = {
  promise: Promise<DaakiyaChatResult>;
  result?: DaakiyaChatResult;
  expiresAt: number;
};

const TTL_MS = 5 * 60_000;
const cache = new Map<string, CacheEntry>();

function keyFor(userId: string, requestId: string) {
  return `${userId}:${requestId}`;
}

function prune(now = Date.now()) {
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
}

/** Return a shared in-flight / completed agent turn for this requestId. */
export function dedupeDaakiyaChatTurn(
  userId: string,
  requestId: string,
  start: () => Promise<DaakiyaChatResult>,
): Promise<DaakiyaChatResult> {
  prune();
  const key = keyFor(userId, requestId);
  const existing = cache.get(key);
  if (existing) return existing.promise;

  const promise = start()
    .then((result) => {
      const row = cache.get(key);
      if (row) row.result = result;
      return result;
    })
    .catch((error) => {
      cache.delete(key);
      throw error;
    });

  cache.set(key, { promise, expiresAt: Date.now() + TTL_MS });
  return promise;
}

/** Test helper. */
export function clearDaakiyaChatCache() {
  cache.clear();
}
