import { emitEvent } from "@/lib/events";
import { isFeeRequest } from "@/lib/daakiya-chat";
import { refundCredits, reserveCredits } from "@/lib/credits";
import { getOrCreateProfile, serializeProfile } from "@/lib/profile";
import {
  createGmailDraft,
  deleteGmailDraft,
  encodeRawMessage,
  getGmailAccessToken,
  getMessage,
  isReplyableAddress,
  parseEmailAddress,
  sendGmailDraft,
  sendGmailMessage,
} from "@/lib/gmail";
import { runStructured } from "@/lib/llm";
import { MailDraft, Usage, User } from "@/lib/models";
import { TASK_CREDITS } from "@/lib/plans";
import { PROMPTS } from "@/lib/prompts";
import { draftSchema } from "@/lib/schemas";

export class FeeMailError extends Error {
  constructor() {
    super("Looks suspicious: this mail asks for a fee.");
    this.name = "FeeMailError";
  }
}

/** Agent propose_draft: body comes from the model. Charges email_draft. Never sends. */
export async function createProposedDraft(userId: string, messageId: string, body: string) {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const accessToken = await getGmailAccessToken(user);
  const message = await getMessage(accessToken, messageId);
  if (isFeeRequest(`${message.subject}\n${message.snippet}\n${message.body}\n${body}`)) {
    throw new FeeMailError();
  }
  const trimmed = body.replace(/\s+/g, " ").trim();
  if (!trimmed) throw new Error("Draft body is empty.");
  const to = parseEmailAddress(message.from);
  const warning = isReplyableAddress(message.from)
    ? ""
    : "This address looks automated. Read the draft carefully before you approve it.";
  const from = user.gmail?.email || user.email;
  const subject = message.subject?.startsWith("Re:") ? message.subject : `Re: ${message.subject || "(no subject)"}`;
  await reserveCredits(userId, TASK_CREDITS.email_draft);
  try {
    await Usage.create({
      userId,
      task: "email_draft",
      model: "agent",
      credits: TASK_CREDITS.email_draft,
      ok: true,
    });

    const raw = encodeRawMessage({
      from,
      to,
      subject,
      body: trimmed,
      inReplyTo: message.rfcMessageId,
      references: message.rfcMessageId,
    });

    let gmailDraftId = "";
    try {
      gmailDraftId = await createGmailDraft(accessToken, raw, message.threadId);
    } catch (error) {
      console.error("Could not create the Gmail draft", error);
    }

    const doc = await MailDraft.create({
      userId,
      gmailThreadId: message.threadId,
      gmailMessageId: message.id,
      gmailDraftId,
      to,
      subject,
      body: trimmed,
      status: "pending",
      warning,
    });

    await emitEvent({
      userId,
      type: "draft.created",
      sourceBot: "mail",
      payload: { subject, draftId: String(doc._id), via: "agent" },
    });

    return {
      id: String(doc._id),
      to: doc.to,
      subject: doc.subject,
      body: doc.body,
      status: doc.status,
      warning: doc.warning,
    };
  } catch (error) {
    await refundCredits(userId, TASK_CREDITS.email_draft);
    throw error;
  }
}

export async function createReplyDraft(userId: string, messageId: string, instruction = "") {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const accessToken = await getGmailAccessToken(user);
  const message = await getMessage(accessToken, messageId);
  if (isFeeRequest(`${message.subject}\n${message.snippet}\n${message.body}\n${instruction}`)) {
    throw new FeeMailError();
  }
  const profile = serializeProfile(await getOrCreateProfile(userId));
  const to = parseEmailAddress(message.from);
  const warning = isReplyableAddress(message.from)
    ? ""
    : "This address looks automated. Read the draft carefully before you approve it.";

  const drafted = await runStructured({
    userId,
    task: "email_draft",
    schema: draftSchema,
    system: PROMPTS.draft,
    profile,
    prompt: `${instruction.trim() ? `The user asked: ${instruction.trim()}\n` : ""}Reply to this email.\nFrom: ${message.from}\nSubject: ${message.subject}\n\n${message.body || message.snippet}`,
    maxOutputTokens: 900,
  });

  const from = user.gmail?.email || user.email;
  const subject = drafted.subject || `Re: ${message.subject}`;
  const raw = encodeRawMessage({
    from,
    to,
    subject,
    body: drafted.body,
    inReplyTo: message.rfcMessageId,
    references: message.rfcMessageId,
  });

  let gmailDraftId = "";
  try {
    gmailDraftId = await createGmailDraft(accessToken, raw, message.threadId);
  } catch (error) {
    console.error("Could not create the Gmail draft", error);
  }

  const doc = await MailDraft.create({
    userId,
    gmailThreadId: message.threadId,
    gmailMessageId: message.id,
    gmailDraftId,
    to,
    subject,
    body: drafted.body,
    status: "pending",
    warning,
  });

  await emitEvent({
    userId,
    type: "draft.created",
    sourceBot: "mail",
    payload: { subject, draftId: String(doc._id) },
  });

  return {
    id: String(doc._id),
    to: doc.to,
    subject: doc.subject,
    body: doc.body,
    status: doc.status,
    warning: doc.warning,
  };
}

export async function approveDraft(userId: string, draftId: string, body?: string) {
  const draft = await MailDraft.findOne({ _id: draftId, userId, status: "pending" });
  if (!draft) throw new Error("Draft not found");
  const edited = Boolean(body?.trim() && body.trim() !== draft.body);
  if (body?.trim()) draft.body = body.trim();

  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const accessToken = await getGmailAccessToken(user);

  if (draft.gmailDraftId && !edited) {
    await sendGmailDraft(accessToken, draft.gmailDraftId);
  } else {
    const from = user.gmail?.email || user.email;
    const raw = encodeRawMessage({
      from,
      to: draft.to,
      subject: draft.subject,
      body: draft.body,
    });
    if (draft.gmailDraftId) {
      await deleteGmailDraft(accessToken, draft.gmailDraftId).catch(() => undefined);
    }
    await sendGmailMessage(accessToken, raw, draft.gmailThreadId);
  }

  draft.status = "sent";
  await draft.save();
  return { id: String(draft._id), status: draft.status };
}

export async function discardDraft(userId: string, draftId: string) {
  const draft = await MailDraft.findOne({ _id: draftId, userId, status: "pending" });
  if (!draft) throw new Error("Draft not found");
  if (draft.gmailDraftId) {
    const user = await User.findById(userId);
    if (user) {
      const accessToken = await getGmailAccessToken(user).catch(() => "");
      if (accessToken) await deleteGmailDraft(accessToken, draft.gmailDraftId).catch(() => undefined);
    }
  }
  draft.status = "discarded";
  await draft.save();
  return { id: String(draft._id), status: draft.status };
}
