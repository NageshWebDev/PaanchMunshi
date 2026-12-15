import { refundCredits } from "@/lib/credits";
import { DRAFT_NEEDS_NAME, DRAFT_WHICH, FEE_REPLY, SEND_MANY, SEND_NONE, SEND_OFF, draftComposeAsk, isFeeRequest } from "@/lib/daakiya-chat";
import { searchCompanyMail } from "@/lib/mail-check";
import { FeeMailError, approveDraft, createReplyDraft } from "@/lib/mail-draft";
import { mailResultsSchema, pickDraftThread } from "@/lib/mail-results";
import { loadLastMailResults, saveLastMailResults } from "@/lib/mail-session";
import { MailDraft, User } from "@/lib/models";
import { TASK_CREDITS } from "@/lib/plans";

function personLabel(target: string) {
  return target.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export async function composeAskedDraft(userId: string, text: string) {
  if (isFeeRequest(text)) return { clarify: FEE_REPLY };
  const ask = draftComposeAsk(text);
  if (!ask?.target) return { clarify: DRAFT_NEEDS_NAME };
  const saved = await loadLastMailResults(userId);
  let card = saved ? pickDraftThread(ask.target, saved) : null;
  let searched = false;
  if (!card) {
    searched = true;
    const after = new Date();
    after.setDate(after.getDate() - 90);
    const digest = await searchCompanyMail(userId, {
      after,
      label: "the last 90 days",
      companies: [{ name: ask.target }],
    });
    const results = mailResultsSchema.parse(digest.mail_results);
    await saveLastMailResults(userId, results);
    card = pickDraftThread(ask.target, results, true);
  }
  if (!card) {
    if (searched) await refundCredits(userId, TASK_CREDITS.email_classify);
    return { clarify: DRAFT_WHICH };
  }
  if (isFeeRequest(`${card.title} ${card.company ?? ""}`)) {
    if (searched) await refundCredits(userId, TASK_CREDITS.email_classify);
    return { clarify: FEE_REPLY };
  }
  if (searched) await refundCredits(userId, TASK_CREDITS.email_classify);
  let draft;
  try {
    draft = await createReplyDraft(userId, card.id, text);
  } catch (error) {
    if (error instanceof FeeMailError) return { clarify: FEE_REPLY };
    throw error;
  }
  const about = ask.topic ? ` about ${ask.topic}` : "";
  const ready = `Draft ready for ${personLabel(ask.target)}${about}.`;
  if (!ask.send) return { draft, text: `${ready} You click Send.` };
  const user = await User.findById(userId).select("daakiyaCanSend");
  if (user?.daakiyaCanSend !== true) return { draft, text: `${ready} ${SEND_OFF}` };
  await approveDraft(userId, draft.id);
  return { draft: { ...draft, status: "sent" }, text: `Sent to ${draft.to}.` };
}

export async function sendLatestDraft(userId: string) {
  const user = await User.findById(userId).select("daakiyaCanSend");
  if (!user) throw new Error("User not found");
  if (user.daakiyaCanSend !== true) return { sent: false, text: SEND_OFF };
  const pending = await MailDraft.find({ userId, status: "pending" }).sort({ createdAt: -1 });
  if (pending.length === 0) return { sent: false, text: SEND_NONE };
  if (pending.length > 1) return { sent: false, text: SEND_MANY };
  const row = pending[0];
  await approveDraft(userId, String(row._id));
  return {
    sent: true,
    text: `Sent to ${row.to}.`,
    draft: {
      id: String(row._id),
      to: row.to,
      subject: row.subject,
      body: row.body,
      status: "sent",
      warning: row.warning ?? "",
    },
  };
}
