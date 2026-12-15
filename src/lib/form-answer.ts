import { emitEvent } from "@/lib/events";
import { runStructured } from "@/lib/llm";
import { getOrCreateProfile, serializeProfile } from "@/lib/profile";
import { PROMPTS } from "@/lib/prompts";
import { formAnswerSchema } from "@/lib/schemas";

export async function answerScreeningQuestion(userId: string, question: string) {
  const profile = serializeProfile(await getOrCreateProfile(userId));
  const answer = await runStructured({
    userId,
    task: "form_answer",
    schema: formAnswerSchema,
    system: PROMPTS.form,
    profile,
    prompt: question.slice(0, 2000),
    maxOutputTokens: 400,
  });
  await emitEvent({
    userId,
    type: "application.filled",
    sourceBot: "apply",
  });
  return answer;
}
