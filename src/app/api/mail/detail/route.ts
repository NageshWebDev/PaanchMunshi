import { z } from "zod";
import { handle, json } from "@/lib/api";
import { refundCredits } from "@/lib/credits";
import { getGmailAccessToken, getMessage } from "@/lib/gmail";
import { chargeMailLookup } from "@/lib/mail-check";
import { mailDetailSchema, pickMailCard } from "@/lib/mail-results";
import { loadLastMailResults, mailDetailCard, RUN_SEARCH_FIRST } from "@/lib/mail-session";
import { TASK_CREDITS } from "@/lib/plans";
import { requireUser } from "@/lib/session";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(500),
});

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = bodySchema.parse(await request.json());
    const saved = await loadLastMailResults(String(user._id));
    const card = saved ? pickMailCard(body.text, saved) : null;
    if (!card) return json({ text: RUN_SEARCH_FIRST });
    const credits = await chargeMailLookup(String(user._id));
    try {
      const accessToken = await getGmailAccessToken(user);
      const message = await getMessage(accessToken, card.id);
      const date = Number.isNaN(message.date.getTime())
        ? card.date
        : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(message.date);
      const detail = mailDetailSchema.parse(
        mailDetailCard({
          id: message.id,
          subject: message.subject || card.title,
          from: message.from,
          date,
          excerpt: message.body || message.snippet,
        }),
      );
      return json({ mail_detail: detail, credits });
    } catch (error) {
      await refundCredits(String(user._id), TASK_CREDITS.email_classify);
      throw error;
    }
  });
}
