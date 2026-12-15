/** Daakiya agent loop budget. Reads use mail_chat (0 credits); drafts use email_draft. */
export const DAAKIYA_AGENT_BUDGET = {
  maxSteps: 5,
  timeoutMs: 20_000,
  mailExcerptChars: 1500,
} as const;

/** USD per 1,000,000 tokens. Base gateway rates, before regional surcharges. */
export const MODEL_RATES = {
  "anthropic/claude-haiku-5.5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "openai/gpt-6-luna": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "anthropic/claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "openai/gpt-6.1-sol": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
} as const;

export type GatewayModel = keyof typeof MODEL_RATES;

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
};

export function estimateCostUsd(model: string, usage: TokenUsage) {
  const rates = MODEL_RATES[model as GatewayModel] ?? MODEL_RATES["anthropic/claude-haiku-5.5"];
  const uncached = Math.max(0, usage.inputTokens - usage.cachedTokens);
  return (
    (uncached * rates.input +
      usage.cachedTokens * rates.cacheRead +
      usage.cacheWriteTokens * rates.cacheWrite +
      usage.outputTokens * rates.output) /
    1_000_000
  );
}

type UsageLike = {
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedInputTokens?: number | null;
  inputTokenDetails?: {
    noCacheTokens?: number | null;
    cacheReadTokens?: number | null;
    cacheWriteTokens?: number | null;
  } | null;
};

export function readUsage(usage: UsageLike | undefined): TokenUsage {
  const cached = usage?.inputTokenDetails?.cacheReadTokens ?? usage?.cachedInputTokens ?? 0;
  const cacheWriteTokens = usage?.inputTokenDetails?.cacheWriteTokens ?? 0;
  const noCache = usage?.inputTokenDetails?.noCacheTokens;
  const inputTokens =
    usage?.inputTokens ??
    (noCache ?? 0) + (cached ?? 0) + cacheWriteTokens;
  return {
    inputTokens,
    outputTokens: usage?.outputTokens ?? 0,
    cachedTokens: cached ?? 0,
    cacheWriteTokens,
  };
}
