import { crewBlurb } from "@/lib/crew";
import { companiesInText, platformsInText, roleFocus, type CompanyAsk } from "@/lib/mail-query";
import { TASK_CREDITS } from "@/lib/plans";

export type DaakiyaWho = "darzi" | "harkara" | "munim" | "ustaad";

export type DaakiyaCue =
  | { kind: "greeting" }
  | { kind: "role" }
  | { kind: "play" }
  | { kind: "handoff"; who: DaakiyaWho }
  | { kind: "access" }
  | { kind: "explain" }
  | { kind: "offdesk" }
  | { kind: "ack" }
  | { kind: "chat" }
  | { kind: "agent" };

/** Server + client (via next.config env). Unset = today's daakiyaIntent routes. */
export function daakiyaAgentEnabled() {
  return process.env.DAAKIYA_AGENT === "1";
}

export type DaakiyaIntent =
  | { kind: "chat"; cue: DaakiyaCue }
  | { kind: "draft_list" }
  | { kind: "draft_compose"; target: string | null; topic: string; send: boolean }
  | { kind: "draft_send" }
  | { kind: "last" }
  | { kind: "detail" }
  | { kind: "check"; window: MailWindow | null };

export const DRAFT_NEEDS_NAME = "I draft replies to job mail threads — name the person or open that email first.";
export const DRAFT_WHICH = "Which email or company?";
export const FEE_REPLY = "Looks suspicious: this mail asks for a fee. I won't draft a reply about how to pay.";
export const SEND_OFF = "The draft is ready. You click Send. Sending from chat is off in Bot settings.";
export const SEND_NONE = "There's no draft to send. Ask me to draft a reply first.";
export const SEND_MANY = "More than one draft is waiting. Click Send on the one you want.";

const DRAFT_GENERIC = new Set([
  "hr",
  "recruiter",
  "hiring",
  "manager",
  "someone",
  "anyone",
  "person",
  "company",
  "them",
  "me",
  "you",
  "reply",
  "mail",
  "email",
  "interview",
  "status",
]);

export function draftComposeAsk(text: string): { target: string | null; topic: string; send: boolean } | null {
  const q = normalizeChat(text);
  const composing = /\b(draft|write|compose)\b/.test(q) && /\b(reply|replies|mail|email|note)\b/.test(q);
  const writingTo = /\b(write|draft|compose)\b/.test(q) && /\bto\b/.test(q);
  if (!composing && !writingTo) return null;
  const aimed = q.match(/\b(?:for|to)\s+(?:(?:a|an|the|my)\s+)?([a-z][a-z0-9.'-]*)/);
  const word = aimed?.[1] ?? "";
  const target = word && !DRAFT_GENERIC.has(word) ? word : null;
  const topic = q.match(/\b(?:asking about|regarding|about)\s+(.+)$/)?.[1]?.trim() ?? "";
  const send = /\b(send it|send the mail|send the email|send the draft|send this|and send|then send)\b/.test(q);
  return { target, topic, send };
}

/** A clear ask to send the draft already on the desk. "ok" and "go ahead" are not this. */
export function isDraftSend(text: string) {
  const q = normalizeChat(text);
  if (draftComposeAsk(q)) return false;
  return /\b(send it|send the mail|send the email|send the draft|send this|send that|please send)\b/.test(q);
}

/** Payment demand. Aadhaar, PAN, a bank statement, and a phone number are not this. */
export function isFeeRequest(text: string) {
  const q = text.toLowerCase();
  if (/\b(registration fee|refundable deposit|processing fee|security deposit|payment link|how (do i|to) pay|pay to confirm|pay a fee)\b/.test(q)) {
    return true;
  }
  return /\b(pay|fee|deposit)\b/.test(q) && /(₹|rs\.?\s?\d|\binr\b)/.test(q);
}

function isDraftList(q: string) {
  if (draftComposeAsk(q)) return false;
  return (
    /\b(my drafts|pending drafts|show drafts|list drafts|drafts waiting)\b/.test(q) ||
    (/\b(show|list|pending|waiting)\b/.test(q) && /\bdrafts?\b/.test(q))
  );
}

export type MailWindow = {
  after: Date;
  before?: Date;
  label: string;
  domains?: string[];
  platform?: string;
  terms?: string[];
  topic?: string;
  companies?: CompanyAsk[];
};

const STOCK_REDIRECT = "i'm the mail munshi — i can check job emails or draft a reply.";

export function normalizeChat(text: string) {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isAccess(q: string) {
  if (platformsInText(q)) return false;
  return (
    /\b(access|permission|permissions|connected|connection|linked)\b/.test(q) ||
    (/\bdo you have\b/.test(q) && /\b(access|gmail|account|permission)\b/.test(q)) ||
    /\bcan you (read|see|open)\b/.test(q) ||
    /\b(which|what) .{0,32}\b(account|inbox)\b/.test(q) ||
    /\bwhich gmail\b/.test(q)
  );
}

function isRole(q: string) {
  if (/\b(check|scan|inbox|unread|drafts?|repl(y|ies)|last|find)\b/.test(q)) return false;
  return /\b(what (do|does) you do|what you do|who are you|what can you do|what more|what else|how can you help|what are you for|what is your role|what's your role|your role|tell me about yourself|introduce yourself|about you)\b/.test(q);
}

const JOB_SITES = "/desk/job-sites";

type FaqTopic =
  | "read"
  | "send"
  | "disconnect"
  | "store"
  | "delete"
  | "role"
  | "recruiter"
  | "find"
  | "interview"
  | "remind"
  | "connect"
  | "duration"
  | "setup"
  | "credits"
  | "after"
  | "edit"
  | "ignore";

/** FAQ topics. A dated mail ask ("emails this week") stays a search. */
function faqTopic(q: string): FaqTopic | null {
  if (/\b(emails?|mails?)\b/.test(q) && /\b(last \d+|this week|this month|last month|yesterday|today)\b/.test(q)) return null;
  if (isDraftSend(q) || draftComposeAsk(q) || isDraftList(q)) return null;
  if (/\bcredits?\b/.test(q) || (/\bhow much\b/.test(q) && /\b(cost|check|draft)\b/.test(q))) return "credits";
  if (/\b(edit|change|revise|tweak)\b/.test(q) && /\b(draft|reply)\b/.test(q)) return "edit";
  if (/\b(delete|archive)\b/.test(q) || (/\b(edit|change|modify)\b/.test(q) && /\b(gmail|inbox)\b/.test(q))) return "delete";
  if (/\b(disconnect|unlink|revoke)\b/.test(q)) return "disconnect";
  if (
    /\b(store|stored|privacy)\b/.test(q) ||
    /\bwho sees\b/.test(q) ||
    (/\b(share|shared|sell)\b/.test(q) && /\b(data|mails?|emails?|gmail|inbox|info|information|drafts?)\b/.test(q))
  ) {
    return "store";
  }
  if (/\b(remind|ping|notify|watcher)\b/.test(q) || /\blet me know when\b/.test(q)) return "remind";
  if (/\b(how long|how fast|how quick|first check)\b/.test(q) && /\b(check|scan|inbox|gmail|mail|minute)\b/.test(q)) return "duration";
  if (/\b(after|once|when) (i |you )?(connect|connected|connecting)\b/.test(q)) return "connect";
  if (/\b(set ?up|get started|how do i start|what do i need)\b/.test(q)) return "setup";
  if (/\bafter (a |the )?check\b/.test(q) || /\bwhat (do|will) (i|you) see\b/.test(q) || /\bwhat happens after\b/.test(q)) return "after";
  if (
    /\bhow (do|does|will|can) you (find|spot|detect|choose|know)\b/.test(q) ||
    /\bhow (does|do) (a |the )?check\b/.test(q) ||
    /\bjob sites\b/.test(q) ||
    /\bwatch (list|domains)\b/.test(q)
  ) {
    return "find";
  }
  if (/\b(interviews?|rejections?|rejected)\b/.test(q) && /\b(do you|can you|will you|label|summarize|notice|catch|handle|spot)\b/.test(q)) return "interview";
  if (/\b(don't|do not) read\b/.test(q) && /\b(personal|whole|all|inbox|everything)\b/.test(q)) return "read";
  if (/\b(ignore|mute|turn off|switch off|stop reading|don't read|do not read)\b/.test(q)) return "ignore";
  if (
    /\bwhat (will|do|can) you read\b/.test(q) ||
    /\b(whole|entire) inbox\b/.test(q) ||
    /\bonly job mail\b/.test(q) ||
    /\ball (my )?(mail|email|gmail)\b/.test(q) ||
    /\b(do|will) you read\b/.test(q)
  ) {
    return "read";
  }
  if (/\b(will|do|can) you send\b/.test(q) || /\bwithout asking\b/.test(q) || /\bauto-?send\b/.test(q) || /\bnever send\b/.test(q) || /\bpermissions?\b/.test(q)) return "send";
  if (/\bwhat can you do( for me)?\b/.test(q)) return "role";
  if (/\brecruiters?\b/.test(q) && /\b(reply|replies|respond)\b/.test(q)) return "recruiter";
  return null;
}

function isExplain(q: string) {
  return faqTopic(q) !== null;
}

export function isDaakiyaCapabilitiesAsk(text: string) {
  return faqTopic(normalizeChat(text)) === "role";
}

function isScan(q: string) {
  return (
    /\b(check|scan|inbox|unread)\b/.test(q) ||
    /\b(gmail|emails?|mails?)\b/.test(q) ||
    /\bnew (job )?(mail|email)s?\b/.test(q)
  );
}

function isMailTask(q: string) {
  return (
    isScan(q) ||
    /\b(drafts?|repl(y|ies)|waiting|digest)\b/.test(q) ||
    /\blast\b/.test(q) ||
    /\bwhat did\b/.test(q)
  );
}

function isSocialAside(q: string) {
  if (companiesInText(q) || platformsInText(q) || roleFocus(q)) return false;
  if (/\b(check|scan|inbox|unread|drafts?|repl(y|ies)|gmail|emails?|mails?)\b/.test(q)) return false;
  return true;
}

function isGreeting(q: string) {
  const cleaned = q.replace(/\b(daakiya|munshi)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned || isMailTask(cleaned) || isAccess(cleaned) || isRole(cleaned)) return false;
  return /^(hi+|hello+|hey+|heya|yo|namaste|namaskar|good morning|good afternoon|good evening|how are you|how're you|how r u|how r you|how do you do|how's it going|hows it going|what's up|whats up|sup|ok|okay|cool)\b/.test(
    cleaned,
  );
}

function isClosing(q: string) {
  if (!isSocialAside(q)) return false;
  return /\b(bye+|goodbye|good\s*bye|take care|see you|see ya|cya|later|good night)\b/.test(q);
}

function isThanks(q: string) {
  if (!isSocialAside(q)) return false;
  return /\b(thanks|thank you|thankyou|thank u|thx|ty|appreciat\w*|helpful|good job|good work|nice one|nice job|well done|great|nice)\b/.test(q);
}

function isPlay(q: string) {
  return /\b(favou?rite|colou?r|joke|weather|rain|cricket|movie|song|food)\b/.test(q);
}

const NON_JOB_MAIL =
  /\b((air|flight|plane|train|bus|movie|cinema|concert|event|match) tickets?|tickets?)\b|\b(book|booking|reserve) (a |my |the )?(flight|flights|hotel|ticket|tickets|room|cab|train)\b|\b(shopping|amazon|flipkart|myntra|order confirmation|parcel)\b|\b(otp|one[- ]time (password|code)|bank|statement|upi|netbanking|credit card|debit card)\b|\b(personal mail|family mail)\b/;

function isNonJobMail(q: string) {
  if (companiesInText(q) || platformsInText(q) || roleFocus(q)) return false;
  if (/\b(jobs?|recruiter|recruiting|interview|hiring|application)\b/.test(q)) return false;
  return NON_JOB_MAIL.test(q);
}

function redirectWho(q: string): DaakiyaWho | undefined {
  if (/\b(darzi|resume|cv|tailor)\b/.test(q)) return "darzi";
  if (/\bharkara\b/.test(q) || /\b(apply|applying|submit)\b/.test(q)) return "harkara";
  if (/\b(munim|tracker|ledger)\b/.test(q) || /\bfollow-?ups?\b/.test(q)) return "munim";
  if (/\b(ustaad|interview prep|mock interview)\b/.test(q)) return "ustaad";
  return undefined;
}

function isAffirm(q: string) {
  return /^(yes+|yeah+|yep|yup|sure|ok|okay|please|go ahead|do it)( (please|pls))?$/.test(q);
}

function offeredCheck(prev: string) {
  return /want me to check|shall i (see|check)|say the word|i'll check/i.test(prev);
}

function isSinceLastCheck(q: string) {
  return /\bsince (the )?last check\b/.test(q) || /\bwhat'?s new\b/.test(q) || /\bwhats new\b/.test(q);
}

function isPreviousDigest(q: string) {
  return /\b(last|previous|earlier) (check|digest|scan)\b/.test(q) || /\bwhat did\b/.test(q);
}

export function proseFormat(text: string): "bullets" | "short" | undefined {
  const q = text.toLowerCase();
  if (/\bin bullet points\b/.test(q)) return "bullets";
  if (/\bshort\b/.test(q)) return "short";
  return undefined;
}

export function applyProseFormat(reply: string, format: "bullets" | "short" | undefined) {
  const text = reply.trim();
  if (!format || !text) return reply;
  if (format === "short") return text.split(/(?<=[.!?])\s/)[0] ?? text;
  const bits = text.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
  if (bits.length < 2) return `• ${text}`;
  return bits.map((part) => `• ${part}`).join("\n");
}

function isMailFollowUp(q: string) {
  if (/\b(last|previous|earlier) (check|digest|scan)\b/.test(q)) return false;
  if (/\bwhat did (the|my) last\b/.test(q)) return false;
  if (companiesInText(q) || platformsInText(q) || roleFocus(q)) return false;
  if (/\b(emails?|mails?)\b/.test(q) && /\b(last \d+|this week|this month|last month|yesterday|today)\b/.test(q)) return false;
  if (/\b(this|that) (mail|email|one|thread|message)\b/.test(q)) return true;
  if (/\bthe [a-z0-9]+ one\b/.test(q)) return true;
  if (/\bwhat did i get\b/.test(q) || /\bwhat i got\b/.test(q)) return true;
  if (/\bwhat('?s| is) inside\b/.test(q) || /\bopen it\b/.test(q) || /\btell me more\b/.test(q)) return true;
  if (/\bthread\b/.test(q) || /\bfinal response\b/.test(q)) return true;
  if (/\bwhat did they say\b/.test(q) || /\bresponse from (them|her|him)\b/.test(q)) return true;
  if (/\bwhat('?s| is) in (this|that) mail\b/.test(q)) return true;
  if (/\bopen (this|that) thread\b/.test(q) || /\bsummarize (this|that) mail\b/.test(q)) return true;
  const words = q.split(/\s+/).filter(Boolean);
  return /\bwhy\b/.test(q) && words.length <= 6 && !/\b(credits?|send|permission)\b/.test(q);
}

export function mailWindow(text: string, now = new Date()): MailWindow | null {
  const q = normalizeChat(text);
  const named = platformsInText(q);
  const domains = named?.domains;
  const focus = roleFocus(q);
  const companies = companiesInText(text);
  let after: Date | null = null;
  let before: Date | undefined;
  let label = "";
  const days = q.match(/\blast (\d+) days?\b/);
  const weeks = q.match(/\blast (\d+) weeks?\b/);
  if (weeks) {
    const count = Math.min(12, Math.max(1, Number(weeks[1])));
    after = new Date(now);
    after.setDate(after.getDate() - 7 * count);
    label = `the last ${count} week${count === 1 ? "" : "s"}`;
  } else if (days) {
    const count = Math.min(90, Math.max(1, Number(days[1])));
    after = new Date(now);
    after.setDate(after.getDate() - count);
    label = `the last ${count} day${count === 1 ? "" : "s"}`;
  } else if (/\b(this week|past week|last week)\b/.test(q)) {
    after = new Date(now);
    after.setDate(after.getDate() - 7);
    label = "the last 7 days";
  } else if (/\bthis month\b/.test(q)) {
    after = new Date(now.getFullYear(), now.getMonth(), 1);
    label = "this month";
  } else if (/\blast month\b/.test(q)) {
    after = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    before = new Date(now.getFullYear(), now.getMonth(), 1);
    label = "last month";
  } else if (/\btoday\b/.test(q)) {
    after = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    label = "today";
  } else if (/\byesterday\b/.test(q)) {
    after = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    before = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    label = "yesterday";
  }
  if (!after && !domains && !focus && !companies?.length) return null;
  if (!after) {
    after = new Date(now);
    after.setDate(after.getDate() - (companies?.length ? 90 : 7));
    label = companies?.length ? "the last 90 days" : "the last 7 days";
  }
  return {
    after,
    before,
    label,
    domains,
    platform: named?.label,
    terms: focus ? [...focus.needles, ...focus.related] : undefined,
    topic: focus?.topic,
    companies,
  };
}

/** Today's router. Ignores DAAKIYA_AGENT so fallbacks and stock paths stay stable. */
export function daakiyaIntentCore(text: string, now = new Date(), previousReply = ""): DaakiyaIntent {
  const q = normalizeChat(text);
  if (isDraftSend(q)) return { kind: "draft_send" };
  const composeEarly = draftComposeAsk(q);
  if (composeEarly) return { kind: "draft_compose", target: composeEarly.target, topic: composeEarly.topic, send: composeEarly.send };
  if (isDraftList(q)) return { kind: "draft_list" };
  if (isExplain(q)) return { kind: "chat", cue: { kind: "explain" } };
  if (isAccess(q)) return { kind: "chat", cue: { kind: "access" } };
  if (isRole(q)) return { kind: "chat", cue: { kind: "role" } };
  if (isAffirm(q) && offeredCheck(previousReply)) {
    const after = new Date(now);
    after.setDate(after.getDate() - 7);
    return { kind: "check", window: { after, label: "the last 7 days" } };
  }
  if (isClosing(q) || isThanks(q)) return { kind: "chat", cue: { kind: "ack" } };
  if (isGreeting(q)) return { kind: "chat", cue: { kind: "greeting" } };
  const who = redirectWho(q);
  if (who && !isMailTask(q)) return { kind: "chat", cue: { kind: "handoff", who } };
  if (isPlay(q) && !isMailTask(q)) return { kind: "chat", cue: { kind: "play" } };
  if (isMailFollowUp(q)) return { kind: "detail" };
  if (isSinceLastCheck(q)) return { kind: "check", window: null };
  if (isPreviousDigest(q)) return { kind: "last" };
  if (isNonJobMail(q)) return { kind: "chat", cue: { kind: "offdesk" } };
  if (companiesInText(text) || isScan(q) || platformsInText(q) || roleFocus(q)) {
    const window = mailWindow(text, now);
    if (window) return { kind: "check", window };
    const after = new Date(now);
    after.setDate(after.getDate() - 7);
    return { kind: "check", window: { after, label: "the last 7 days" } };
  }
  return { kind: "chat", cue: { kind: "chat" } };
}

/** FAQ chips, capabilities card, and social acks — no LLM, 0 credits when agent is on. */
export function isDaakiyaStockNoLlm(text: string, now = new Date(), previousReply = "") {
  const intent = daakiyaIntentCore(text, now, previousReply);
  return (
    intent.kind === "chat" &&
    (intent.cue.kind === "explain" || intent.cue.kind === "ack" || intent.cue.kind === "greeting")
  );
}

export function daakiyaIntent(text: string, now = new Date(), previousReply = ""): DaakiyaIntent {
  const intent = daakiyaIntentCore(text, now, previousReply);
  if (!daakiyaAgentEnabled()) return intent;
  if (intent.kind === "draft_send") return intent;
  if (
    intent.kind === "chat" &&
    (intent.cue.kind === "explain" || intent.cue.kind === "ack" || intent.cue.kind === "greeting")
  ) {
    return intent;
  }
  return { kind: "chat", cue: { kind: "agent" } };
}

export function sameReply(a: string, b: string) {
  const left = normalizeChat(a);
  const right = normalizeChat(b);
  return left.length > 0 && left === right;
}

export function looksLikeScanClaim(text: string) {
  return /no new job emails|scanned \d+/i.test(text);
}

export function buildDaakiyaTurn(input: {
  text: string;
  cue: DaakiyaCue;
  gmailConnected: boolean | null;
  gmailEmail?: string;
  gmailAccounts?: string[];
  previousReply: string;
  extra?: string;
}) {
  const gmail = input.gmailConnected === null ? "unknown" : input.gmailConnected ? "yes" : "no";
  const accounts = accountList(input);
  const session = input.gmailEmail?.trim().toLowerCase() || accounts[0] || "none";
  const who = input.cue.kind === "handoff" ? input.cue.who : "none";
  const lines = [
    "FACTS",
    `gmailConnected: ${gmail}`,
    `gmailAccount: ${accounts.join(", ") || "none"}`,
    `sessionReads: ${session}`,
    `cue: ${input.cue.kind}`,
    `otherMunshi: ${who}`,
    `draftCredits: ${TASK_CREDITS.email_draft}`,
    "scanRan: no",
    `previousReply: ${input.previousReply.trim() || "none"}`,
  ];
  if (input.extra?.trim()) lines.push(`rewrite: ${input.extra.trim()}`);
  lines.push("", "USER", input.text.slice(0, 2000));
  return lines.join("\n");
}

export function replyNeedsRewrite(
  reply: string,
  previousReply: string,
  cue: DaakiyaCue,
  gmailConnected: boolean | null,
  gmailEmail = "",
  accounts: string[] = [],
) {
  if (looksLikeScanClaim(reply) || sameReply(reply, STOCK_REDIRECT)) {
    return "A scan was not run. Answer in new words, with no inbox counts.";
  }
  if (sameReply(reply, previousReply)) {
    return "That repeated the previous reply. Write it differently.";
  }
  const q = normalizeChat(reply);
  if (cue.kind === "access" && gmailConnected === true && /\bnot (yet|connected)\b/.test(q)) {
    return "Gmail is connected. Answer yes, and do not say it is missing.";
  }
  if (cue.kind === "access" && gmailConnected === false && /^(yes|yeah|yep)\b/.test(q)) {
    return "Gmail is not connected. Answer no.";
  }
  const account = gmailEmail.trim().toLowerCase();
  const required = [...new Set([account, ...accounts.map((item) => item.trim().toLowerCase())].filter((item) => item.includes("@")))];
  const missing = required.find((item) => !reply.toLowerCase().includes(item));
  if (cue.kind === "access" && gmailConnected === true && missing) {
    return `Name this exact account: ${missing}. Do not invent a different address.`;
  }
  if (
    cue.kind === "ack" &&
    (/\b(hello|good to see you|want me to check|i'll check|let me check|don't cover|do not cover|beyond mail)\b/.test(q) ||
      /^(hi|hey)\b/.test(q))
  ) {
    return "A short thanks or goodbye is enough. Do not greet them again, refuse, or offer a new mail check.";
  }
  if (cue.kind === "offdesk" && /\b(last check|scanned|no job mail|since the last)\b/i.test(reply)) {
    return "Do not describe a mail check. This desk only reads job mail. Offer to look at that.";
  }
  if (cue.kind === "role" && !/\b(mail|gmail|draft|reply|replies)\b/.test(q)) {
    return "Say what you do with job mail, drafts, and their click to send.";
  }
  if (cue.kind === "handoff" && !new RegExp(`\\b${cue.who}\\b`, "i").test(reply)) {
    return `Name ${cue.who} once. Do not offer to check mail.`;
  }
  return null;
}

export function composeDaakiyaReply(input: {
  text: string;
  cue: DaakiyaCue;
  gmailConnected: boolean | null;
  gmailEmail?: string;
  gmailAccounts?: string[];
  previousReply: string;
}) {
  const options = linesFor(input);
  if (input.cue.kind === "ack") {
    return options.find((line) => !sameReply(line, input.previousReply)) ?? options[0];
  }
  let hash = 0;
  const seed = `${input.previousReply}\n${input.text}`;
  for (let index = 0; index < seed.length; index += 1) hash = (hash + seed.charCodeAt(index)) % 997;
  for (let index = 0; index < options.length; index += 1) {
    const line = options[(hash + index) % options.length];
    if (!sameReply(line, input.previousReply) && !sameReply(line, STOCK_REDIRECT) && !looksLikeScanClaim(line)) {
      return line;
    }
  }
  return options[0];
}

function linesFor(input: { text: string; cue: DaakiyaCue; gmailConnected: boolean | null; gmailEmail?: string; gmailAccounts?: string[] }) {
  const q = normalizeChat(input.text);
  if (input.cue.kind === "ack") {
    if (isClosing(q)) return ["Bye — ask anytime about job mail.", "Anytime.", "Happy to help."];
    return ["Anytime.", "Happy to help.", "Bye — ask anytime about job mail."];
  }
  if (input.cue.kind === "greeting") {
    if (/\bhow are you\b|\bhow're you\b|\bhow r u\b|\bwhat's up\b|\bwhats up\b/.test(q)) {
      return [
        "I'm well, thank you for asking. Want me to check new job emails?",
        "Doing fine here. I can look at job mail whenever you like.",
        "All good on my side. Shall I see what's new in job mail?",
      ];
    }
    return [
      "Hi. Good to see you. Want me to check new job emails?",
      "Hello. I'm around. Want me to check new job emails?",
      "Hey. Say the word and I'll check new job emails.",
    ];
  }
  if (input.cue.kind === "role") {
    return [
      "I check job mail, summarize threads, and draft replies. You click Send. Apply, resume, and the tracker are other desks.",
      "This desk is job mail: a check, a short summary, and drafts you send. Darzi, Harkara, and Munim handle the rest.",
      "I read job mail and draft replies for you to send. I don't apply, tailor a resume, or keep the tracker.",
    ];
  }
  if (input.cue.kind === "explain") {
    return explainLines(q);
  }
  if (input.cue.kind === "play") {
    if (/\bcolou?r\b/.test(q)) {
      return [
        "Inbox cream and stamp-red, maybe. I can check job emails too, if you want.",
        "I'd pick stamp-red, like a waiting envelope. Shall I look at job mail?",
        "The cream of an old envelope, if I had to choose. Want me to check new job emails?",
      ];
    }
    return [
      "Ha, that's a nice detour. I'm better with job mail. Want me to check?",
      "I'll leave that one smiling. Job emails are the part I can actually help with.",
      "Fun question. When you want, I can look through job mail or draft a reply.",
    ];
  }
  if (input.cue.kind === "handoff") {
    return [crewBlurb(input.cue.who)];
  }
  if (input.cue.kind === "access") {
    const accounts = accountList(input);
    const session = (input.gmailEmail?.trim() || accounts[0] || "").toLowerCase();
    if (input.gmailConnected === true && accounts.length > 1 && session) {
      const rest = accounts.filter((account) => account !== session);
      return [
        `This session reads ${session}. Also on file: ${rest.join(", ")}. I can read job mail and draft replies. You click Send.`,
        `I read ${session} for job mail right now. ${rest.join(", ")} is connected too. You click Send on any draft.`,
      ];
    }
    if (input.gmailConnected === true && session) {
      return [
        `Yes. I have access to ${session}. I can read job mail there and draft replies. You click Send.`,
        `${session} is the Gmail this session reads. I draft replies from it, and you click Send.`,
      ];
    }
    if (input.gmailConnected === true) {
      return [
        "Yes, Gmail is connected, but the address isn't saved. Reconnect Gmail and I can name the account.",
        "I can read a connected Gmail, though the address isn't on file. Reconnect it and I'll tell you which one.",
      ];
    }
    if (input.gmailConnected === false) {
      return [
        "No Gmail account is connected yet. Connect one and I can name it.",
        "Not yet. There is no account on file. Connect Gmail and I'll tell you which one I can read.",
      ];
    }
    return ["I'm still checking which Gmail is connected. I can read job mail and draft replies once I know. You click Send."];
  }
  if (input.cue.kind === "offdesk") {
    return [
      "I only read job mail on this desk — boards, recruiters, and company threads. I can look through those if you want.",
      "Tickets, shopping, and bank mail stay outside this desk. Ask me about job mail and I'll look.",
      "That's personal mail, so I'll leave it. Want me to check job mail instead?",
    ];
  }
  return [
    "I don't cover that. Job mail and reply drafts are the work on this desk.",
    "I'll stay with job mail. I can read it or draft a reply.",
    "That's beyond mail. Ask me about job emails or a reply draft.",
  ];
}

export function daakiyaDrafts(pending: number, mentionCredits: boolean) {
  const cost = mentionCredits ? ` A draft costs ${TASK_CREDITS.email_draft} credits.` : "";
  if (pending) {
    return `These replies are waiting. Approve one to send it, or discard it. You click Send.${cost}`;
  }
  if (mentionCredits) {
    return `No drafts are waiting. I can draft a reply when a job email needs one. You click Send.${cost}`;
  }
  return "No drafts are waiting.";
}

function accountList(input: { gmailEmail?: string; gmailAccounts?: string[] }) {
  const seen = new Set<string>();
  const accounts: string[] = [];
  for (const value of [...(input.gmailAccounts ?? []), input.gmailEmail ?? ""]) {
    const email = value.trim().toLowerCase();
    if (!email.includes("@") || seen.has(email)) continue;
    seen.add(email);
    accounts.push(email);
  }
  return accounts;
}

function creditPhrase(count: number) {
  return `${count} credit${count === 1 ? "" : "s"}`;
}

/** Compact desk facts for the agent system prompt. No credit/token talk. */
export function daakiyaAgentFactSheet() {
  return [
    "Read job mail from Naukri, LinkedIn, Instahyre, Indeed, company sites the user adds, plus ATS and named hiring threads — not the whole inbox.",
    "Find mail by company, role, platform, or date. Default window is 7 days; named company uses 90 days.",
    "Never send mail. Draft replies only; the user clicks Send on the draft card.",
    "Do not delete, archive, label, or edit messages in Gmail.",
    "Fee/payment asks in mail: refuse to draft a pay-how reply.",
    "Stay on job mail. Gently redirect off-topic asks.",
  ].join("\n");
}

function explainLines(q: string) {
  const topic = faqTopic(q);
  if (topic === "credits") {
    return [
      `A mail check costs ${creditPhrase(TASK_CREDITS.email_classify)}. A reply draft costs ${creditPhrase(TASK_CREDITS.email_draft)}. Questions like this are free.`,
      `Looking through job mail costs ${creditPhrase(TASK_CREDITS.email_classify)}. Drafting a reply costs ${creditPhrase(TASK_CREDITS.email_draft)}. Chat is free.`,
    ];
  }
  if (topic === "edit") {
    return [
      "Yes. Edit the draft on the card, then click Send.",
      "You can change the draft on its card before you send it.",
    ];
  }
  if (topic === "delete") {
    return [
      "No. I don't delete, archive, or edit mail in Gmail. I only work on drafts.",
      "Your Gmail stays as it is. I don't delete, archive, or change messages — drafts only.",
    ];
  }
  if (topic === "disconnect") {
    return [
      "Yes. You can disconnect Gmail anytime in Settings, on Account.",
      "Anytime. Settings, then Account, is where Gmail disconnects.",
    ];
  }
  if (topic === "store") {
    return [
      "I keep what's needed on this desk: session ids, mail metadata, and drafts you ask for. I don't sell that.",
      "It's used to help on this desk — the session, a bit of mail metadata, and drafts you request. It isn't sold.",
    ];
  }
  if (topic === "remind") {
    return [
      "I can't ping you when someone replies yet. I can show the mail and any draft; Munim can watch follow-ups later.",
      "There's no watcher on this desk yet. Ask me to show the mail or a draft, and Munim can take follow-ups later.",
    ];
  }
  if (topic === "duration") {
    return [
      "A first check is usually under a minute. A heavy inbox can take longer.",
      "Most first checks finish within a minute. A crowded inbox takes more time.",
    ];
  }
  if (topic === "connect") {
    return [
      "Once Gmail is connected, I can check job mail when you ask or tap a chip.",
      "After you connect Gmail, ask me or tap a chip and I'll check job mail.",
    ];
  }
  if (topic === "setup") {
    return [
      `Connect Gmail, and Job sites are already on at ${JOB_SITES}. Custom company sites there are optional.`,
      `Connect Gmail to start. Boards default on at ${JOB_SITES}, and you can add a company site if you want.`,
    ];
  }
  if (topic === "after") {
    return [
      "You get a short summary and cards for the job mail, or a clear note if there's nothing new.",
      "After a check I show a short summary and the job-mail cards. If it's empty, I say so.",
    ];
  }
  if (topic === "find") {
    return [
      `I use the boards and company sites on ${JOB_SITES}, plus ATS, and the company or dates you ask for.`,
      `Job sites on ${JOB_SITES} set the watch list. ATS stays included, and your ask narrows the range.`,
    ];
  }
  if (topic === "interview") {
    return [
      "Yes, when they show up in job mail. I label them and can summarize the thread.",
      "Interview notes and rejections are included when they arrive as job mail. I label and summarize them.",
    ];
  }
  if (topic === "ignore") {
    return [
      `Turn a board off, or add a company site, on ${JOB_SITES}. You can also ask me for one named platform.`,
      `Boards and custom sites are on ${JOB_SITES}. Turn one off there, or ask for a single platform.`,
    ];
  }
  if (topic === "read") {
    return [
      `I read job mail from your Job sites — Naukri, LinkedIn, Instahyre, Indeed, and company sites you add — plus ATS and hiring threads you name. Not the whole inbox.`,
      `Job mail only: boards and custom sites on ${JOB_SITES}, ATS, and hiring threads you ask about. The rest of Gmail stays put.`,
    ];
  }
  if (topic === "send") {
    return [
      "Never without you. I draft the reply, and you click Send.",
      "I won't send on my own. The draft waits until you click Send.",
    ];
  }
  if (topic === "role") {
    return [
      "Read job mail from Naukri, LinkedIn, Instahyre and Indeed\nFind mail by company, role or date\nDraft replies on the card — you click Send",
      "Read job mail from Naukri, LinkedIn, Instahyre and Indeed\nFind mail by company, role or date\nDraft replies for you to send — you click Send",
    ];
  }
  if (topic === "recruiter") {
    return [
      "I draft the reply to a recruiter. You click Send.",
      "Recruiter replies stay drafts until you send them.",
    ];
  }
  return [
    "I read job mail, summarize a thread, and draft a reply. You click Send.",
    "Job mail and reply drafts are the work on this desk. You click Send.",
  ];
}
