import { z } from "zod";
import { isBulkApplyDigest, mailRelevance, mailSearchSummary, platformLabel, roleAtCompany, senderLabel, type RoleFocus } from "@/lib/mail-query";

export const mailItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  company: z.string().optional(),
  city: z.string().optional(),
  platform: z.string().optional(),
  date: z.string().optional(),
  type: z.enum(["applied", "invite", "alert", "product", "task", "auto_reply"]),
  match: z.enum(["exact", "related"]),
  from: z.string().optional(),
  gmailUrl: z.string().optional(),
});

export const mailResultsSchema = z.object({
  kind: z.literal("mail_results"),
  query: z.object({
    label: z.string(),
    timeframe: z.string().optional(),
    platforms: z.array(z.string()).optional(),
    keywords: z.array(z.string()).optional(),
    companies: z.array(z.string()).optional(),
  }),
  counts: z.object({
    exact: z.number().int().nonnegative(),
    related: z.number().int().nonnegative(),
    applied: z.number().int().nonnegative(),
    invites: z.number().int().nonnegative(),
    alerts: z.number().int().nonnegative(),
    product: z.number().int().nonnegative().optional(),
    tasks: z.number().int().nonnegative().optional(),
    autoReplies: z.number().int().nonnegative().optional(),
  }),
  exact: z.array(mailItemSchema),
  related: z.array(mailItemSchema),
  emptyHint: z.string().optional(),
  cta: z.string().optional(),
});

export type MailItem = z.infer<typeof mailItemSchema>;
export type MailResults = z.infer<typeof mailResultsSchema>;

export const mailDetailSchema = z.object({
  kind: z.literal("mail_detail"),
  subject: z.string().min(1),
  from: z.string(),
  date: z.string().optional(),
  excerpt: z.string(),
  gmailUrl: z.string(),
  line: z.string().min(1),
});

export type MailDetail = z.infer<typeof mailDetailSchema>;

const DETAIL_STOP = new Set([
  "the", "this", "that", "mail", "email", "one", "what", "about", "got", "inside", "tell", "more", "open", "why", "did", "get", "you", "your", "please", "can", "from",
  "thread", "final", "response", "they", "say", "them", "her", "him", "summarize", "said",
]);

const DRAFT_RANK: Record<MailItem["type"], number> = {
  invite: 0,
  applied: 1,
  task: 2,
  alert: 3,
  auto_reply: 9,
  product: 9,
};

export function pickDraftThread(target: string, results: MailResults, allowUnnamed = false): MailItem | null {
  const needle = target.toLowerCase();
  const job = [...results.exact, ...results.related].filter((item) => item.type !== "product" && item.type !== "auto_reply");
  const named = job
    .filter((item) => `${item.title} ${item.company ?? ""} ${item.from ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => DRAFT_RANK[a.type] - DRAFT_RANK[b.type]);
  if (named[0]) return named[0];
  if (!allowUnnamed) return null;
  return [...job].sort((a, b) => DRAFT_RANK[a.type] - DRAFT_RANK[b.type])[0] ?? null;
}

export function pickMailCard(text: string, results: MailResults): MailItem | null {
  const items = [...results.exact, ...results.related];
  if (!items.length) return null;
  const hints = (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((word) => !DETAIL_STOP.has(word));
  if (hints.length) {
    const named = items.find((item) => {
      const blob = `${item.title} ${item.company ?? ""} ${item.platform ?? ""}`.toLowerCase();
      return hints.some((hint) => blob.includes(hint));
    });
    if (named) return named;
  }
  return items[0] ?? null;
}

export type MailResultRow = {
  id: string;
  subject: string;
  from: string;
  snippet?: string;
  date?: string;
  relevance: "exact" | "related";
  bucket: "applied" | "invite" | "alert" | "product" | "task" | "auto_reply";
};

function displayDate(value?: string) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value.length <= 24 ? value : undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(date);
}

function gmailUrl(id: string) {
  return `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(id)}`;
}

function listedRole(row: MailResultRow, keywords: string[]) {
  if (!keywords.length) return false;
  const focus: RoleFocus = { topic: "role", needles: keywords, related: [], relatedLabel: "Node/React", strict: true };
  return mailRelevance({ subject: row.subject, snippet: row.snippet, from: row.from }, focus) === "exact";
}

function toItem(row: MailResultRow): MailItem {
  const keepSubject = row.bucket === "product" || row.bucket === "auto_reply" || row.bucket === "task";
  const hit = keepSubject ? null : roleAtCompany(row.subject);
  const title = hit?.role || row.subject.replace(/\p{Extended_Pictographic}/gu, "").replace(/[\uFE0E\uFE0F\u200D]/g, "").replace(/\s+/g, " ").trim() || "Email";
  const platform = platformLabel(row.from);
  const date = displayDate(row.date);
  const from = senderLabel(row.from);
  return {
    id: row.id,
    title,
    ...(hit?.company ? { company: hit.company } : {}),
    ...(hit?.place ? { city: hit.place } : {}),
    ...(platform ? { platform } : {}),
    ...(from ? { from } : {}),
    ...(date ? { date } : {}),
    type: row.bucket,
    match: row.relevance,
    gmailUrl: gmailUrl(row.id),
  };
}

function tagCounts(items: MailItem[]) {
  return {
    applied: items.filter((item) => item.type === "applied").length,
    invites: items.filter((item) => item.type === "invite").length,
    alerts: items.filter((item) => item.type === "alert").length,
    tasks: items.filter((item) => item.type === "task").length,
    autoReplies: items.filter((item) => item.type === "auto_reply").length,
  };
}

function countPhrase(count: number, one: string, many: string) {
  if (!count) return "";
  return `${count} ${count === 1 ? one : many}`;
}

function tagSentence(counts: { applied: number; invites: number; alerts: number; tasks?: number; autoReplies?: number; product?: number }) {
  const parts = [
    countPhrase(counts.applied, "applied", "applied"),
    countPhrase(counts.invites, "invite", "invites"),
    countPhrase(counts.alerts, "job alert", "job alerts"),
    countPhrase(counts.tasks ?? 0, "task", "tasks"),
    countPhrase(counts.autoReplies ?? 0, "auto-reply", "auto-replies"),
    countPhrase(counts.product ?? 0, "product email", "product emails"),
  ].filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return `${parts[0]}.`;
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}.`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}.`;
}

export function buildMailResults(input: {
  label: string;
  platform?: string;
  topic?: string;
  keywords?: string[];
  relatedLabel?: string;
  companies?: string[];
  rows: MailResultRow[];
}): MailResults {
  const keywords = input.keywords ?? [];
  const kept = input.rows.filter((row) => !isBulkApplyDigest(row.subject) || listedRole(row, keywords));
  const companies = input.companies?.filter(Boolean);
  if (companies?.length) {
    const jobs = kept.filter((row) => row.bucket !== "product").slice(0, 8).map(toItem);
    const product = kept.filter((row) => row.bucket === "product").slice(0, 8).map(toItem);
    const tags = tagCounts(jobs);
    const counts = {
      exact: jobs.length,
      related: 0,
      ...tags,
      product: product.length,
    };
    const names = companies.join(", ");
    const empty = counts.exact + (counts.product ?? 0) === 0;
    return mailResultsSchema.parse({
      kind: "mail_results",
      query: { label: names, timeframe: input.label, companies },
      counts,
      exact: jobs,
      related: product,
      ...(empty ? { emptyHint: `No mail from ${names} in ${input.label}.`, cta: "Show a wider range?" } : {}),
    });
  }
  const exact = kept.filter((row) => row.relevance === "exact").slice(0, 8).map(toItem);
  const related = kept.filter((row) => row.relevance === "related").slice(0, 8).map(toItem);
  const tags = tagCounts(exact);
  const counts = {
    exact: exact.length,
    related: related.length,
    ...tags,
  };
  const relatedLabel = input.relatedLabel || "Node/React";
  const emptyHint = counts.exact === 0 ? (input.topic ? `No ${input.topic} mail ${input.label}.` : `No job mail in ${input.label}.`) : undefined;
  const cta =
    counts.exact > 0
      ? undefined
      : related.length
        ? `Show related ${relatedLabel} alerts?`
        : input.topic
          ? `Show all job mail ${input.label}?`
          : undefined;
  return mailResultsSchema.parse({
    kind: "mail_results",
    query: {
      label: input.topic || input.platform || "job mail",
      timeframe: input.label,
      ...(input.platform ? { platforms: [input.platform] } : {}),
      ...(keywords.length ? { keywords } : {}),
    },
    counts,
    exact,
    related,
    ...(emptyHint ? { emptyHint } : {}),
    ...(cta ? { cta } : {}),
  });
}

export function mailResultsSummary(results: MailResults) {
  const companies = results.query.companies;
  if (companies?.length) {
    const names = companies.join(", ");
    const range = results.query.timeframe || "that range";
    const product = results.counts.product ?? 0;
    const jobs = results.counts.exact;
    if (jobs + product === 0) return `No mail from ${names} in ${range}.`;
    return tagSentence({ ...results.counts, product });
  }
  const topic = results.query.keywords?.length ? results.query.label : undefined;
  return mailSearchSummary({
    count: results.counts.exact,
    label: results.query.timeframe || results.query.label,
    platform: results.query.platforms?.join(" and "),
    topic,
    applied: results.counts.applied,
    invites: results.counts.invites,
    alerts: results.counts.alerts,
    related: results.counts.related,
  });
}
