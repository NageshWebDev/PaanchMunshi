import { DeskSession } from "@/lib/models";
import { clipAtWord } from "@/lib/mail-query";
import { mailResultsSchema, type MailDetail, type MailResults } from "@/lib/mail-results";

export const RUN_SEARCH_FIRST = "Run a search first.";

export async function saveLastMailResults(userId: string, results: MailResults) {
  const parsed = mailResultsSchema.parse(results);
  await DeskSession.updateOne({ userId, bot: "mail" }, { $set: { lastMailResults: parsed } }, { upsert: true });
}

export async function loadLastMailResults(userId: string): Promise<MailResults | null> {
  const session = await DeskSession.findOne({ userId, bot: "mail" }).lean();
  const parsed = mailResultsSchema.safeParse(session?.lastMailResults);
  return parsed.success ? parsed.data : null;
}

export function detailLine(excerpt: string, subject: string) {
  const sentence = excerpt.split(/(?<=[.!?])\s/)[0]?.trim() ?? "";
  if (sentence.length >= 12 && sentence.length <= 180) return sentence;
  const title = subject.replace(/\s+/g, " ").trim();
  return title || "Here's that mail.";
}

export function mailDetailCard(input: {
  id: string;
  subject: string;
  from: string;
  date?: string;
  excerpt: string;
}): MailDetail {
  const excerpt = clipAtWord(input.excerpt, 420);
  const subject = input.subject.replace(/\s+/g, " ").trim() || "(no subject)";
  return {
    kind: "mail_detail",
    subject,
    from: input.from.replace(/\s+/g, " ").trim(),
    ...(input.date ? { date: input.date } : {}),
    excerpt,
    gmailUrl: `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(input.id)}`,
    line: detailLine(excerpt, subject),
  };
}
