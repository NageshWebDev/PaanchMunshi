import { z } from "zod";
import { handle, json } from "@/lib/api";
import { TailoredResumeDoc } from "@/lib/models";
import { consumeRateLimit } from "@/lib/rate-limit";
import { tailorResume } from "@/lib/resume-bot";
import { requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const rows = await TailoredResumeDoc.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();
    return json({
      resumes: rows.map((row) => ({
        id: String(row._id),
        createdAt: row.createdAt,
        result: row.result,
        jobDescription: String(row.jobDescription).slice(0, 280),
      })),
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = z
      .object({ jobDescription: z.string().min(40).max(20_000) })
      .parse(await request.json());
    await consumeRateLimit(String(user._id), "resume");
    const resume = await tailorResume(String(user._id), body.jobDescription);
    return json(resume);
  });
}
