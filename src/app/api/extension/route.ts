import { z } from "zod";
import { serializeApplication, upsertApplication } from "@/lib/applications";
import { handle, json } from "@/lib/api";
import { emitEvent } from "@/lib/events";
import { answerScreeningQuestion } from "@/lib/form-answer";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getOrCreateProfile, serializeProfile } from "@/lib/profile";
import { applicationInputSchema } from "@/lib/schemas";
import { requireExtensionUser } from "@/lib/session";

export async function GET(request: Request) {
  return handle(async () => {
    const user = await requireExtensionUser(request);
    if (!user) return json({ error: "Extension token was rejected." }, 401);
    const profile = serializeProfile(await getOrCreateProfile(String(user._id)));
    return json({ profile });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireExtensionUser(request);
    if (!user) return json({ error: "Extension token was rejected." }, 401);
    const body = z
      .object({
        action: z.enum(["log", "answer"]),
        application: applicationInputSchema.optional(),
        question: z.string().max(2000).optional(),
      })
      .parse(await request.json());

    if (body.action === "answer") {
      if (!body.question?.trim()) return json({ error: "Add the question to answer." }, 400);
      await consumeRateLimit(String(user._id), "extension-answer");
      const answer = await answerScreeningQuestion(String(user._id), body.question);
      return json({ answer });
    }

    if (!body.application) return json({ error: "Add the job you want to log." }, 400);
    const doc = await upsertApplication({
      userId: String(user._id),
      company: body.application.company,
      role: body.application.role,
      platform: body.application.platform,
      link: body.application.link,
      dateApplied: new Date(),
      status: "applied",
      note: body.application.notes || "Logged from the Chrome extension. You submitted the form.",
      source: "extension",
    });
    await emitEvent({
      userId: String(user._id),
      type: "application.logged",
      sourceBot: "apply",
      targetBot: "tracker",
      applicationId: String(doc._id),
      payload: { company: doc.company, role: doc.role, platform: doc.platform },
    });
    return json({ application: serializeApplication(doc) });
  });
}
