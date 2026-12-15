import { generateText, Output, stepCountIs, type ModelMessage, type ToolSet } from "ai";
import { ZodError, type z } from "zod";
import { estimateCostUsd, readUsage } from "@/lib/cost";
import { refundCredits, reserveCredits, SpendCapError } from "@/lib/credits";
import { Usage } from "@/lib/models";
import { TASK_CREDITS, type LlmTask } from "@/lib/plans";
import { acquireLlmSlot } from "@/lib/rate-limit";

const FAST = {
  primary: "anthropic/claude-haiku-5.5",
  fallback: "openai/gpt-6-luna",
} as const;

const STRONG = {
  primary: "anthropic/claude-sonnet-5",
  fallback: "openai/gpt-6.1-sol",
} as const;

const TASK_MODELS: Record<LlmTask, { primary: string; fallback: string; reasoning: "low" | "medium" }> =
  {
    email_classify: { ...FAST, reasoning: "low" },
    email_extract: { ...FAST, reasoning: "low" },
    email_draft: { ...FAST, reasoning: "low" },
    resume_parse: { ...FAST, reasoning: "low" },
    form_answer: { ...FAST, reasoning: "low" },
    weekly_summary: { ...FAST, reasoning: "low" },
    mail_chat: { ...FAST, reasoning: "low" },
    resume_tailor: { ...STRONG, reasoning: "medium" },
  };

export function routeFor(task: LlmTask) {
  const route = TASK_MODELS[task];
  if (task === "resume_tailor") {
    return {
      primary: process.env.MODEL_RESUME || route.primary,
      fallback: process.env.MODEL_RESUME_FALLBACK || route.fallback,
      reasoning: route.reasoning,
    };
  }
  if (task === "resume_parse") {
    return {
      primary: process.env.MODEL_PARSE || route.primary,
      fallback: process.env.MODEL_PARSE_FALLBACK || route.fallback,
      reasoning: route.reasoning,
    };
  }
  return {
    primary: process.env.MODEL_EMAIL || route.primary,
    fallback: process.env.MODEL_EMAIL_FALLBACK || route.fallback,
    reasoning: route.reasoning,
  };
}

/** A bad JSON shape is not retried on the fallback model. That would bill two models for one credit. */
export function isSchemaFailure(error: unknown) {
  if (error instanceof ZodError) return true;
  if (!(error instanceof Error)) return false;
  if (error.name === "NoObjectGeneratedError" || error.name === "ZodError") return true;
  return /no structured output|did not match schema/i.test(error.message);
}

function errorBlob(error: unknown): string {
  if (!(error instanceof Error)) return String(error ?? "");
  const cause = error.cause instanceof Error ? error.cause.message : "";
  return `${error.name}\n${error.message}\n${cause}`;
}

/** Short desk-safe line when a model call fails. */
export function llmFailureReply(error: unknown) {
  const blob = errorBlob(error);
  if (/credit card|customer_verification_required/i.test(blob)) {
    return "I can't draft yet — Vercel AI Gateway needs a card on the team account. Add one in Vercel → AI, then try again.";
  }
  if (/AI_GATEWAY|api key|unauthorized|401|invalid.?key/i.test(blob)) {
    return "I can't reach the AI gateway. Check AI_GATEWAY_API_KEY and try again.";
  }
  if (/SpendCapError|daily AI limit/i.test(blob)) {
    return "The daily AI limit is reached. Try again tomorrow.";
  }
  return "Something went wrong.";
}

export async function assertDailySpendAllowed() {
  const raw = process.env.MAX_DAILY_LLM_USD;
  if (raw === undefined || raw.trim() === "") return;
  const cap = Number(raw);
  if (!Number.isFinite(cap)) return;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const [row] = await Usage.aggregate<{ total: number }>([
    { $match: { createdAt: { $gte: start } } },
    { $group: { _id: null, total: { $sum: "$costUsd" } } },
  ]);
  if ((row?.total ?? 0) >= cap) throw new SpendCapError();
}

function cacheControl(model: string) {
  if (!model.startsWith("anthropic/")) return undefined;
  return { anthropic: { cacheControl: { type: "ephemeral" as const } } };
}

export function stableProfileBlock(profile: unknown) {
  return `PROFILE\n${JSON.stringify(profile)}`;
}

type RunArgs<T> = {
  userId: string;
  task: LlmTask;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  profile?: unknown;
  maxOutputTokens?: number;
};

async function callModel<T>(
  model: string,
  args: RunArgs<T>,
  reasoning: "low" | "medium",
) {
  const messages: ModelMessage[] = [];
  const cache = cacheControl(model);
  if (args.profile !== undefined) {
    messages.push({
      role: "user",
      content: stableProfileBlock(args.profile),
      providerOptions: cache,
    });
  }
  messages.push({ role: "user", content: args.prompt });

  const result = await generateText({
    model,
    instructions: cache ? { role: "system", content: args.system, providerOptions: cache } : args.system,
    messages,
    maxOutputTokens: args.maxOutputTokens ?? 2500,
    maxRetries: 1,
    reasoning,
    output: Output.object({ schema: args.schema }),
  });

  return { output: result.output, usage: readUsage(result.usage) };
}

/**
 * One entry point for every bot. Checks credits, routes the task to a model,
 * falls back once, validates JSON, and writes a usage row.
 */
export async function runStructured<T>(args: RunArgs<T>): Promise<T> {
  const route = routeFor(args.task);
  const credits = TASK_CREDITS[args.task];
  await assertDailySpendAllowed();
  const release = await acquireLlmSlot(args.userId);
  await reserveCredits(args.userId, credits);

  const attempts = [route.primary, route.fallback];
  let lastError: unknown;

  try {
    for (let index = 0; index < attempts.length; index += 1) {
      const model = attempts[index];
      try {
        const { output, usage } = await callModel(model, args, route.reasoning);
        if (output == null) throw new Error("The model returned no structured output.");
        const parsed = args.schema.parse(output);
        await Usage.create({
          userId: args.userId,
          task: args.task,
          model,
          fallbackUsed: index > 0,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          cachedTokens: usage.cachedTokens,
          cacheWriteTokens: usage.cacheWriteTokens,
          costUsd: estimateCostUsd(model, usage),
          credits,
          ok: true,
        });
        return parsed;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : "Model call failed";
        await Usage.create({
          userId: args.userId,
          task: args.task,
          model,
          fallbackUsed: index > 0,
          credits: 0,
          ok: false,
          error: message.slice(0, 500),
        });
        if (isSchemaFailure(error)) break;
      }
    }
  } finally {
    await release().catch((error) => console.error(error));
  }

  await refundCredits(args.userId, credits);
  throw lastError instanceof Error ? lastError : new Error("AI call failed");
}

type ToolLoopArgs = {
  userId: string;
  task: LlmTask;
  system: string;
  prompt: string;
  tools: ToolSet;
  maxSteps?: number;
  timeoutMs?: number;
  maxOutputTokens?: number;
};

/** Tool-calling loop for Daakiya agent. Uses the task's credit cost (mail_chat = 0). */
export async function runToolLoop(args: ToolLoopArgs) {
  const route = routeFor(args.task);
  const credits = TASK_CREDITS[args.task];
  await assertDailySpendAllowed();
  const release = await acquireLlmSlot(args.userId);
  await reserveCredits(args.userId, credits);

  const attempts = [route.primary, route.fallback];
  let lastError: unknown;
  const maxSteps = args.maxSteps ?? 5;
  const timeoutMs = args.timeoutMs ?? 20_000;

  try {
    for (let index = 0; index < attempts.length; index += 1) {
      const model = attempts[index];
      try {
        const result = await generateText({
          model,
          instructions: args.system,
          prompt: args.prompt,
          tools: args.tools,
          stopWhen: stepCountIs(maxSteps),
          timeout: timeoutMs,
          maxOutputTokens: args.maxOutputTokens ?? 900,
          maxRetries: 1,
          reasoning: route.reasoning,
        });
        const usage = readUsage(result.usage);
        await Usage.create({
          userId: args.userId,
          task: args.task,
          model,
          fallbackUsed: index > 0,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          cachedTokens: usage.cachedTokens,
          cacheWriteTokens: usage.cacheWriteTokens,
          costUsd: estimateCostUsd(model, usage),
          credits,
          ok: true,
        });
        return {
          text: (result.text ?? "").trim(),
          steps: result.steps?.length ?? 0,
          toolNames: (result.steps ?? []).flatMap((step) =>
            (step.toolCalls ?? []).map((call) => String(call.toolName)),
          ),
        };
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : "Model call failed";
        await Usage.create({
          userId: args.userId,
          task: args.task,
          model,
          fallbackUsed: index > 0,
          credits: 0,
          ok: false,
          error: message.slice(0, 500),
        });
      }
    }
  } finally {
    await release().catch((error) => console.error(error));
  }

  await refundCredits(args.userId, credits);
  throw lastError instanceof Error ? lastError : new Error("AI call failed");
}
