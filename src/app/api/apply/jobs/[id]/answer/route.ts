import { z } from "zod";
import { answerApplyQuestion } from "@/lib/apply-batch";
import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const { id } = await context.params;
    const body = z.object({ answer: z.string().trim().min(1).max(4000) }).parse(await request.json());
    try {
      const batch = await answerApplyQuestion(String(user._id), id, body.answer);
      return json({ batch });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/question|answer|profile/i.test(message)) return json({ error: message }, 400);
      throw error;
    }
  });
}
