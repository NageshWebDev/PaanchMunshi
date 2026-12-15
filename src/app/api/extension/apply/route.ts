import { z } from "zod";
import { claimApplyJob, reportApplyRead, reportApplyResult } from "@/lib/apply-batch";
import { handle, json } from "@/lib/api";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireExtensionUser } from "@/lib/session";

const snapshotSchema = z.object({
  company: z.string().max(200).default(""),
  role: z.string().max(200).default(""),
  location: z.string().max(200).default(""),
  remote: z.boolean().default(false),
  ctcText: z.string().max(80).default(""),
  description: z.string().max(4000).default(""),
  external: z.boolean().default(false),
  alreadyApplied: z.boolean().default(false),
  loginWall: z.boolean().default(false),
  captcha: z.boolean().default(false),
  otp: z.boolean().default(false),
  siteError: z.boolean().default(false),
  confirmed: z.boolean().default(false),
});

export async function GET(request: Request) {
  return handle(async () => {
    const user = await requireExtensionUser(request);
    if (!user) return json({ error: "Extension token was rejected." }, 401);
    await consumeRateLimit(String(user._id), "extension-apply", 40);
    const next = await claimApplyJob(String(user._id));
    return json(next);
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireExtensionUser(request);
    if (!user) return json({ error: "Extension token was rejected." }, 401);
    await consumeRateLimit(String(user._id), "extension-apply", 40);
    const body = z
      .object({
        jobId: z.string().min(1),
        phase: z.enum(["read", "result"]),
        tabId: z.number().int().optional(),
        snapshot: snapshotSchema.optional(),
        outcome: z.enum(["applied", "needs_you", "blocked", "skipped", "site_error"]).optional(),
        reason: z.string().max(200).optional(),
        question: z.string().max(2000).optional(),
        options: z.array(z.string().max(200)).max(12).optional(),
        company: z.string().max(200).optional(),
        role: z.string().max(200).optional(),
      })
      .parse(await request.json());
    const userId = String(user._id);
    if (body.phase === "read") {
      if (!body.snapshot) return json({ error: "Add the page snapshot." }, 400);
      const decision = await reportApplyRead(userId, body.jobId, body.snapshot, body.tabId);
      return json(decision);
    }
    if (!body.outcome) return json({ error: "Add the apply result." }, 400);
    const decision = await reportApplyResult(userId, body.jobId, {
      outcome: body.outcome,
      reason: body.reason,
      question: body.question,
      options: body.options,
      company: body.company,
      role: body.role,
    });
    return json(decision);
  });
}
