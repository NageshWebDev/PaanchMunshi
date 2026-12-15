import {
  applyProseFormat,
  buildDaakiyaTurn,
  composeDaakiyaReply,
  daakiyaAgentEnabled,
  daakiyaDrafts,
  daakiyaIntentCore,
  FEE_REPLY,
  isDaakiyaStockNoLlm,
  proseFormat,
  replyNeedsRewrite,
  type DaakiyaCue,
} from "@/lib/daakiya-chat";
import {
  logDaakiyaAgentTurn,
  runDaakiyaAgent,
  type DaakiyaAgentDraft,
} from "@/lib/daakiya-agent";
import { refundCredits } from "@/lib/credits";
import { getGmailAccessToken, getMessage } from "@/lib/gmail";
import { llmFailureReply, runStructured } from "@/lib/llm";
import { chargeMailLookup, runMailCheck, searchCompanyMail, searchJobMail } from "@/lib/mail-check";
import { composeAskedDraft } from "@/lib/mail-compose";
import { FeeMailError } from "@/lib/mail-draft";
import { companiesInText, platformsInText, roleFocus, watchDomains } from "@/lib/mail-query";
import { mailDetailSchema, mailResultsSchema, pickMailCard, type MailDetail, type MailResults } from "@/lib/mail-results";
import { loadLastMailResults, mailDetailCard, RUN_SEARCH_FIRST, saveLastMailResults } from "@/lib/mail-session";
import { Digest, MailDraft, User } from "@/lib/models";
import { TASK_CREDITS } from "@/lib/plans";
import { PROMPTS } from "@/lib/prompts";
import { daakiyaReplySchema } from "@/lib/schemas";

export class DaakiyaMailActionError extends Error {
  constructor() {
    super("That one is a mail action.");
    this.name = "DaakiyaMailActionError";
  }
}

export type DaakiyaChatResult = {
  reply: string;
  mail_results?: MailResults;
  mail_detail?: MailDetail;
  draft?: DaakiyaAgentDraft;
  drafts?: DaakiyaAgentDraft[];
  credits?: number;
};

function cueForLegacy(text: string, gmailConnected: boolean, previousReply = ""): DaakiyaCue {
  const intent = daakiyaIntentCore(text, new Date(), previousReply);
  if (intent.kind === "chat") return intent.cue;
  if ((intent.kind === "check" || intent.kind === "detail" || intent.kind === "draft_compose") && !gmailConnected) {
    return { kind: "access" };
  }
  throw new DaakiyaMailActionError();
}

async function replyAsDaakiyaLlm(
  userId: string,
  text: string,
  previousReply: string,
  cue: DaakiyaCue,
  gmailConnected: boolean,
  gmailEmail: string,
  gmailAccounts: string[],
) {
  const composed = () =>
    applyProseFormat(
      composeDaakiyaReply({ text, cue, gmailConnected, gmailEmail, gmailAccounts, previousReply }),
      proseFormat(text),
    );
  if (cue.kind === "explain" || cue.kind === "ack" || cue.kind === "greeting" || !process.env.AI_GATEWAY_API_KEY?.trim()) {
    return composed();
  }

  try {
    let extra = "";
    let reply = "";
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const parsed = await runStructured({
        userId,
        task: "mail_chat",
        schema: daakiyaReplySchema,
        system: PROMPTS.daakiya,
        prompt: buildDaakiyaTurn({ text, cue, gmailConnected, gmailEmail, gmailAccounts, previousReply, extra }),
        maxOutputTokens: 220,
      });
      reply = parsed.reply.trim();
      const reason = replyNeedsRewrite(reply, previousReply, cue, gmailConnected, gmailEmail, gmailAccounts);
      if (!reason) return applyProseFormat(reply, proseFormat(text));
      extra = reason;
    }
  } catch (error) {
    console.error(error);
  }

  return composed();
}

/** Today's chat-only path. Used when the agent flag is off, or for stock FAQ/social. */
export async function replyAsDaakiya(userId: string, text: string, previousReply: string): Promise<string> {
  const result = await handleDaakiyaChat(userId, text, previousReply);
  return result.reply;
}

async function runLegacyMailAction(userId: string, text: string, previousReply: string): Promise<DaakiyaChatResult> {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const gmailConnected = Boolean(user.gmail?.refreshTokenEnc);
  const intent = daakiyaIntentCore(text, new Date(), previousReply);

  if (intent.kind === "chat") {
    const gmailEmail = user.gmail?.email?.trim() || user.email?.trim() || "";
    const loginEmail = user.email?.trim() ?? "";
    const gmailAccounts = [
      ...new Set([gmailEmail, loginEmail].map((value) => value.toLowerCase()).filter((value) => value.includes("@"))),
    ];
    const reply = await replyAsDaakiyaLlm(
      userId,
      text,
      previousReply,
      intent.cue,
      gmailConnected,
      gmailEmail,
      gmailAccounts,
    );
    return { reply };
  }

  if (!gmailConnected) {
    const gmailEmail = user.gmail?.email?.trim() || user.email?.trim() || "";
    const loginEmail = user.email?.trim() ?? "";
    const gmailAccounts = [
      ...new Set([gmailEmail, loginEmail].map((value) => value.toLowerCase()).filter((value) => value.includes("@"))),
    ];
    const reply = await replyAsDaakiyaLlm(
      userId,
      text,
      previousReply,
      { kind: "access" },
      false,
      gmailEmail,
      gmailAccounts,
    );
    return { reply };
  }

  if (intent.kind === "draft_list") {
    const rows = await MailDraft.find({ userId, status: "pending" }).sort({ createdAt: -1 }).limit(30).lean();
    const drafts = rows.map((row) => ({
      id: String(row._id),
      to: row.to,
      subject: row.subject,
      body: row.body,
      status: row.status,
      warning: row.warning ?? "",
    }));
    return { reply: daakiyaDrafts(drafts.length, false), drafts };
  }

  if (intent.kind === "draft_compose") {
    if (!intent.target) return { reply: "I draft replies to job mail threads — name the person or open that email first." };
    const result = await composeAskedDraft(userId, text).catch((error: unknown) => {
      if (error instanceof FeeMailError) return { clarify: FEE_REPLY };
      throw error;
    });
    if ("clarify" in result && result.clarify) return { reply: result.clarify };
    if ("draft" in result && result.draft) {
      const paid = await User.findById(userId).select("credits.balance");
      return {
        reply: ("text" in result && result.text) || "Draft ready. You click Send.",
        draft: result.draft,
        credits: paid?.credits.balance,
      };
    }
    return { reply: ("text" in result && result.text) || "Which email or company?" };
  }

  if (intent.kind === "detail") {
    const saved = await loadLastMailResults(userId);
    const card = saved ? pickMailCard(text, saved) : null;
    if (!card) return { reply: RUN_SEARCH_FIRST };
    const credits = await chargeMailLookup(userId);
    try {
      const accessToken = await getGmailAccessToken(user);
      const message = await getMessage(accessToken, card.id);
      const date = Number.isNaN(message.date.getTime())
        ? card.date
        : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(
            message.date,
          );
      const detail = mailDetailSchema.parse(
        mailDetailCard({
          id: message.id,
          subject: message.subject || card.title,
          from: message.from,
          date,
          excerpt: message.body || message.snippet,
        }),
      );
      return { reply: detail.line, mail_detail: detail, credits };
    } catch (error) {
      await refundCredits(userId, TASK_CREDITS.email_classify);
      throw error;
    }
  }

  if (intent.kind === "last") {
    const row = await Digest.findOne({ userId, kind: "mail" }).sort({ createdAt: -1 }).lean();
    if (!row) return { reply: "No mail check yet. Ask me to check Gmail." };
    const mail_results = row.mailResults ? mailResultsSchema.parse(row.mailResults) : undefined;
    return { reply: row.summary || "No mail check yet. Ask me to check Gmail.", mail_results };
  }

  if (intent.kind === "check") {
    const window = intent.window;
    if (!window) {
      const digest = await runMailCheck(userId);
      if (digest.mail_results) await saveLastMailResults(userId, mailResultsSchema.parse(digest.mail_results));
      const paid = await User.findById(userId).select("credits.balance");
      return {
        reply: digest.summary || "Mail check finished.",
        mail_results: digest.mail_results ? mailResultsSchema.parse(digest.mail_results) : undefined,
        credits: paid?.credits.balance,
      };
    }
    const named = platformsInText(text);
    const companies = companiesInText(text) ?? window.companies;
    if (companies?.length) {
      const digest = await searchCompanyMail(userId, {
        after: window.after,
        before: window.before,
        label: window.label,
        companies,
      });
      await saveLastMailResults(userId, mailResultsSchema.parse(digest.mail_results));
      const paid = await User.findById(userId).select("credits.balance");
      return { reply: digest.summary, mail_results: digest.mail_results, credits: paid?.credits.balance };
    }
    const domains = window.domains?.length
      ? window.domains
      : named?.domains?.length
        ? named.domains
        : watchDomains(user.watchBoards, user.customJobSites);
    const digest = await searchJobMail(userId, {
      after: window.after,
      before: window.before,
      domains,
      label: window.label,
      platform: window.platform ?? named?.label,
      focus: roleFocus(text),
    });
    await saveLastMailResults(userId, mailResultsSchema.parse(digest.mail_results));
    const paid = await User.findById(userId).select("credits.balance");
    return { reply: digest.summary, mail_results: digest.mail_results, credits: paid?.credits.balance };
  }

  throw new DaakiyaMailActionError();
}

/** Agent stream path: flag on and not a stock FAQ/capabilities/social turn. */
export function shouldStreamDaakiyaAgent(text: string, previousReply = "") {
  return daakiyaAgentEnabled() && !isDaakiyaStockNoLlm(text, new Date(), previousReply);
}

export function daakiyaChatPayload(result: DaakiyaChatResult) {
  return {
    reply: result.reply,
    ...(result.mail_results ? { mail_results: result.mail_results } : {}),
    ...(result.mail_detail ? { mail_detail: result.mail_detail } : {}),
    ...(result.draft ? { draft: result.draft } : {}),
    ...(result.drafts ? { drafts: result.drafts } : {}),
    ...(result.credits != null ? { credits: result.credits } : {}),
  };
}

/** If the user asked to draft and the agent replied without a draft card, use the proven compose path. */
async function finishDraftIfMissing(
  userId: string,
  text: string,
  previousReply: string,
  result: DaakiyaChatResult,
): Promise<DaakiyaChatResult> {
  if (result.draft) return result;
  const intent = daakiyaIntentCore(text, new Date(), previousReply);
  if (intent.kind !== "draft_compose" || !intent.target) return result;
  return runLegacyMailAction(userId, text, previousReply);
}

async function runAgentWithFallback(
  userId: string,
  text: string,
  previousReply: string,
  onStatus?: (text: string) => void,
  onSoftFallback?: () => void,
): Promise<DaakiyaChatResult> {
  const user = await User.findById(userId).select("email gmail.refreshTokenEnc gmail.email");
  if (!user) throw new Error("User not found");
  const gmailConnected = Boolean(user.gmail?.refreshTokenEnc);
  const gmailEmail = user.gmail?.email?.trim() || user.email?.trim() || "";
  const loginEmail = user.email?.trim() ?? "";
  const gmailAccounts = [
    ...new Set([gmailEmail, loginEmail].map((value) => value.toLowerCase()).filter((value) => value.includes("@"))),
  ];

  const agent = await runDaakiyaAgent({ userId, text, previousReply, onStatus });
  if (agent.ok) {
    await logDaakiyaAgentTurn({
      userId,
      text,
      tools: agent.tools,
      steps: agent.steps,
      latencyMs: agent.latencyMs,
      fallback: false,
      creditsCharged: agent.creditsCharged,
    });
    const paid = await User.findById(userId).select("credits.balance");
    const result: DaakiyaChatResult = {
      reply: agent.reply,
      mail_results: agent.mail_results,
      mail_detail: agent.mail_detail,
      draft: agent.draft,
      drafts: agent.drafts,
      credits: paid?.credits.balance,
    };
    if (result.draft) return result;
    const intent = daakiyaIntentCore(text, new Date(), previousReply);
    if (intent.kind === "draft_compose" && intent.target) {
      onSoftFallback?.();
      return finishDraftIfMissing(userId, text, previousReply, result);
    }
    return result;
  }

  await logDaakiyaAgentTurn({
    userId,
    text,
    tools: agent.tools,
    steps: agent.steps,
    latencyMs: agent.latencyMs,
    fallback: true,
    fallbackReason: agent.reason,
    creditsCharged: 0,
  });
  onSoftFallback?.();

  try {
    return await runLegacyMailAction(userId, text, previousReply);
  } catch (error) {
    if (error instanceof DaakiyaMailActionError) {
      const reply = await replyAsDaakiyaLlm(
        userId,
        text,
        previousReply,
        { kind: "chat" },
        gmailConnected,
        gmailEmail,
        gmailAccounts,
      );
      return { reply };
    }
    return { reply: llmFailureReply(error) };
  }
}

export async function handleDaakiyaChat(
  userId: string,
  text: string,
  previousReply: string,
  opts?: { onStatus?: (text: string) => void },
): Promise<DaakiyaChatResult> {
  const user = await User.findById(userId).select("email gmail.refreshTokenEnc gmail.email");
  if (!user) throw new Error("User not found");
  const gmailConnected = Boolean(user.gmail?.refreshTokenEnc);
  const gmailEmail = user.gmail?.email?.trim() || user.email?.trim() || "";
  const loginEmail = user.email?.trim() ?? "";
  const gmailAccounts = [
    ...new Set([gmailEmail, loginEmail].map((value) => value.toLowerCase()).filter((value) => value.includes("@"))),
  ];

  // Flag off: identical to today's chat path.
  if (!daakiyaAgentEnabled()) {
    const cue = cueForLegacy(text, gmailConnected, previousReply);
    const reply = await replyAsDaakiyaLlm(
      userId,
      text,
      previousReply,
      cue,
      gmailConnected,
      gmailEmail,
      gmailAccounts,
    );
    return { reply };
  }

  // Stock FAQ / capabilities / social: no LLM, 0 credits.
  if (isDaakiyaStockNoLlm(text, new Date(), previousReply)) {
    const intent = daakiyaIntentCore(text, new Date(), previousReply);
    if (intent.kind !== "chat") return { reply: composeDaakiyaReply({ text, cue: { kind: "chat" }, gmailConnected, gmailEmail, gmailAccounts, previousReply }) };
    const reply = applyProseFormat(
      composeDaakiyaReply({
        text,
        cue: intent.cue,
        gmailConnected,
        gmailEmail,
        gmailAccounts,
        previousReply,
      }),
      proseFormat(text),
    );
    return { reply };
  }

  return runAgentWithFallback(userId, text, previousReply, opts?.onStatus);
}

/** Shared agent turn for streaming + requestId dedupe (one MailDraft / charge). */
export function startDaakiyaAgentTurn(
  userId: string,
  text: string,
  previousReply: string,
  onStatus?: (text: string) => void,
  onSoftFallback?: () => void,
) {
  return runAgentWithFallback(userId, text, previousReply, onStatus, onSoftFallback);
}

export async function runDaakiyaLegacyFallback(userId: string, text: string, previousReply: string) {
  const user = await User.findById(userId).select("email gmail.refreshTokenEnc gmail.email");
  if (!user) throw new Error("User not found");
  const gmailConnected = Boolean(user.gmail?.refreshTokenEnc);
  const gmailEmail = user.gmail?.email?.trim() || user.email?.trim() || "";
  const loginEmail = user.email?.trim() ?? "";
  const gmailAccounts = [
    ...new Set([gmailEmail, loginEmail].map((value) => value.toLowerCase()).filter((value) => value.includes("@"))),
  ];
  try {
    return await runLegacyMailAction(userId, text, previousReply);
  } catch (error) {
    if (error instanceof DaakiyaMailActionError) {
      const reply = await replyAsDaakiyaLlm(
        userId,
        text,
        previousReply,
        { kind: "chat" },
        gmailConnected,
        gmailEmail,
        gmailAccounts,
      );
      return { reply } satisfies DaakiyaChatResult;
    }
    return { reply: llmFailureReply(error) } satisfies DaakiyaChatResult;
  }
}
