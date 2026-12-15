import {
  decideMailApplication,
  findApplication,
  findOpenApplicationsAtCompany,
  latestMailHistoryDate,
  upsertApplication,
  type HistoryEntry,
} from "@/lib/applications";
import { APP_NAME } from "@/lib/brand";
import { emitEvent } from "@/lib/events";
import {
  companyMailKind,
  companyMailQuery,
  fromMatchesDomains,
  mailBucket,
  mailRelevance,
  matchesCompany,
  platformLabel,
  roleAtCompany,
  watchDomains,
  type CompanyAsk,
  type MailBucket,
  type RoleFocus,
} from "@/lib/mail-query";
import { nextBoardMailAt } from "@/lib/job-sites";
import { buildMailResults, mailResultsSummary } from "@/lib/mail-results";
import {
  encodeRawMessage,
  getGmailAccessToken,
  getMessage,
  getMessageHeaders,
  listByQuery,
  listJobMail,
  sendGmailMessage,
} from "@/lib/gmail";
import { runStructured } from "@/lib/llm";
import { Digest, ProcessedMail, Usage, User } from "@/lib/models";
import { CreditsExhaustedError, refundCredits, reserveCredits, SpendCapError } from "@/lib/credits";
import { RateLimitError } from "@/lib/rate-limit";
import {
  platformFromAddress,
  statusFromEmailLabel,
  TASK_CREDITS,
  type ApplicationStatus,
  type EmailLabel,
} from "@/lib/plans";
import { isJobEmail } from "@/lib/prefilter";
import { PROMPTS } from "@/lib/prompts";
import { emailClassSchema, emailExtractSchema, type EmailClassification } from "@/lib/schemas";
import {
  createStatusProposals,
  decideLedgerMailAction,
  type StatusProposalPayload,
} from "@/lib/status-proposals";

function mailCheckCap(balance: number) {
  const configured = Number(process.env.MAIL_CHECK_MAX ?? 40);
  const limit = Number.isFinite(configured) && configured > 0 ? configured : 40;
  return Math.max(0, Math.min(limit, balance));
}

function mailDate(value: string | null, fallback: Date) {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export async function chargeMailLookup(userId: string) {
  const credits = TASK_CREDITS.email_classify;
  const user = await reserveCredits(userId, credits);
  await Usage.create({ userId, task: "email_classify", model: "gmail", credits, ok: true });
  return user.credits.balance;
}

function sinceInstant(lastCheck: Date | null | undefined) {
  if (!lastCheck) {
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    return weekAgo;
  }
  return lastCheck;
}

async function classify(userId: string, subject: string, from: string, body: string) {
  const first = await runStructured({
    userId,
    task: "email_classify",
    schema: emailClassSchema,
    system: PROMPTS.classify,
    prompt: `From: ${from}\nSubject: ${subject}\n\n${body.slice(0, 6000)}`,
    maxOutputTokens: 700,
  });

  if (first.label === "other" || (first.company && first.role) || first.confidence < 0.4) {
    return first;
  }

  const extracted = await runStructured({
    userId,
    task: "email_extract",
    schema: emailExtractSchema,
    system: PROMPTS.extract,
    prompt: `From: ${from}\nSubject: ${subject}\n\n${body.slice(0, 6000)}`,
    maxOutputTokens: 400,
  });

  return {
    ...first,
    company: first.company ?? extracted.company,
    role: first.role ?? extracted.role,
    date: first.date ?? extracted.date,
  } satisfies EmailClassification;
}

export async function runMailCheck(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const accessToken = await getGmailAccessToken(user);
  const cap = mailCheckCap(user.credits?.balance ?? 0);
  const listed = await listJobMail(
    accessToken,
    { after: sinceInstant(user.lastMailCheckAt), domains: watchDomains(user.watchBoards, user.customJobSites), quiet: true },
    cap,
  );
  const ids = listed.ids;
  if (ids.length === 0) console.info("Gmail job search returned 0", listed.query);

  const items: Array<EmailClassification & { messageId: string; subject: string; from: string }> =
    [];
  const seenMail: { from: string; date: Date }[] = [];
  const pendingProposals: Array<{ title: string; detail: string; payload: StatusProposalPayload }> = [];
  let scanned = 0;
  let skipped = 0;
  let stoppedForCredits = false;

  for (const id of ids) {
    if (items.length >= cap) break;
    const already = await ProcessedMail.findOne({ userId, messageId: id });
    if (already) continue;

    let message;
    try {
      message = await getMessage(accessToken, id);
    } catch (error) {
      console.error("Gmail message failed", id, error);
      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "failed" } },
        { upsert: true },
      );
      continue;
    }
    scanned += 1;
    seenMail.push({ from: message.from, date: message.date });
    if (!isJobEmail(message)) {
      skipped += 1;
      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "done" } },
        { upsert: true },
      );
      continue;
    }

    let classification: EmailClassification;
    try {
      classification = await classify(userId, message.subject, message.from, message.body || message.snippet);
    } catch (error) {
      if (
        error instanceof CreditsExhaustedError ||
        error instanceof SpendCapError ||
        error instanceof RateLimitError
      ) {
        stoppedForCredits = true;
        break;
      }
      console.error("Mail classification failed", id, error);
      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "failed" } },
        { upsert: true },
      );
      continue;
    }

    items.push({
      ...classification,
      messageId: id,
      subject: message.subject,
      from: message.from,
    });

    // Emit rejection.detected at classify time (even when only proposing).
    if (classification.label === "rejection") {
      await emitEvent({
        userId,
        type: "rejection.detected",
        sourceBot: "mail",
        targetBot: "tracker",
        payload: {
          company: classification.company,
          role: classification.role,
          messageId: id,
        },
      });
    }

    const partA = await decideMailApplication({
      userId,
      label: classification.label,
      company: classification.company,
      role: classification.role,
      confidence: classification.confidence,
      summary: classification.summary,
      subject: message.subject,
    });

    const proposedStatus =
      partA.action === "upsert"
        ? partA.status
        : classification.label === "rejection"
          ? ("rejected" as ApplicationStatus)
          : statusFromEmailLabel(classification.label);

    const needsLedger =
      partA.action === "upsert" || (partA.action === "skip" && partA.reason === "rejection_no_row");

    if (!needsLedger || !proposedStatus || !classification.company) {
      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "done" } },
        { upsert: true },
      );
      continue;
    }

    const company = classification.company.trim();
    const role = (classification.role ?? "").trim();
    const when = mailDate(classification.date, message.date);
    const openAtCompany = await findOpenApplicationsAtCompany(userId, company);
    const exactDoc = role ? await findApplication(userId, company, role) : null;
    const exactMatch = exactDoc
      ? {
          id: String(exactDoc._id),
          company: exactDoc.company as string,
          role: exactDoc.role as string,
          status: exactDoc.status as ApplicationStatus,
          latestMailDate: latestMailHistoryDate(exactDoc.history as HistoryEntry[]),
        }
      : null;

    const createNew =
      partA.action === "upsert" &&
      !exactMatch &&
      (classification.label === "invite" ||
        classification.label === "interview" ||
        (classification.label === "update" && partA.status === "applied"));

    const ledger = decideLedgerMailAction({
      label: classification.label,
      company,
      role,
      confidence: classification.confidence,
      proposedStatus,
      mailId: id,
      mailDate: when,
      from: message.from,
      subject: message.subject,
      openAtCompany,
      exactMatch,
      createNew: createNew || (partA.action === "skip" && partA.reason === "rejection_no_row"),
    });

    if (ledger.action === "skip") {
      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "done" } },
        { upsert: true },
      );
      continue;
    }

    if (ledger.action === "propose") {
      pendingProposals.push({
        title: ledger.title,
        detail: ledger.detail,
        payload: ledger.payload,
      });
      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "done" } },
        { upsert: true },
      );
      continue;
    }

    const note = `[${classification.label}] ${classification.summary}`;
    try {
      const application =
        ledger.action === "auto_create"
          ? await upsertApplication({
              userId,
              company,
              role: role || "Unknown role",
              platform: platformFromAddress(message.from),
              dateApplied: when,
              status: ledger.status,
              note,
              source: "mail",
              mailId: id,
              mailDate: when,
            })
          : await upsertApplication({
              userId,
              applicationId: ledger.applicationId,
              company,
              role: role || exactMatch?.role || "Unknown role",
              platform: platformFromAddress(message.from),
              dateApplied: when,
              status: ledger.status,
              note,
              source: "mail",
              mailId: id,
              mailDate: when,
            });

      if (classification.label === "interview") {
        await emitEvent({
          userId,
          type: "interview.detected",
          sourceBot: "mail",
          targetBot: "interview",
          applicationId: String(application._id),
          payload: {
            company: classification.company,
            role: classification.role,
            date: classification.date,
            messageId: id,
          },
        });
      } else {
        await emitEvent({
          userId,
          type: "application.updated",
          sourceBot: "mail",
          targetBot: "tracker",
          applicationId: String(application._id),
          payload: { label: classification.label as EmailLabel },
        });
      }

      await ProcessedMail.updateOne(
        { userId, messageId: id },
        { $setOnInsert: { userId, messageId: id }, $set: { status: "done" } },
        { upsert: true },
      );
    } catch (error) {
      console.error("Mail application write failed; leaving unprocessed", id, error);
      continue;
    }
  }

  if (pendingProposals.length) {
    await createStatusProposals(userId, pendingProposals);
  }

  if (!items.length) console.info("Gmail job check classified none", { scanned, skipped, query: listed.query });
  const mail_results = buildMailResults({
    label: "since the last check",
    rows: items.map((item) => ({
      id: item.messageId,
      subject: item.subject,
      from: item.from,
      date: item.date ?? undefined,
      relevance: "exact" as const,
      bucket: bucketFromLabel(item.label),
    })),
  });
  const summary = stoppedForCredits
    ? `Checked job mail and stopped early because credits ran out. ${items.length} job emails so far.`
    : items.length
      ? mailResultsSummary(mail_results)
      : "No new job mail since the last check.";

  const digest = await Digest.create({
    userId,
    kind: "mail",
    summary,
    items,
    mailResults: mail_results,
    emailed: false,
  });

  user.lastMailCheckAt = new Date();
  const mailAt = nextBoardMailAt(user.boardMailAt, seenMail);
  if (mailAt) {
    user.boardMailAt = mailAt;
    user.markModified("boardMailAt");
  }
  await user.save();

  return {
    id: String(digest._id),
    summary,
    items,
    mail_results,
    stoppedForCredits,
  };
}

const SEARCH_CAP = 100;

function bucketFromLabel(label: string): MailBucket {
  if (label === "interview" || label === "invite") return "invite";
  if (label === "update" || label === "rejection" || label === "applied") return "applied";
  return "alert";
}

async function mapPool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>) {
  const out: R[] = [];
  for (let index = 0; index < items.length; index += size) {
    const chunk = await Promise.all(items.slice(index, index + size).map(fn));
    out.push(...chunk);
  }
  return out;
}

export async function searchJobMail(
  userId: string,
  filter: { after: Date; before?: Date; domains?: string[]; label: string; platform?: string; focus?: RoleFocus },
  opts?: { charge?: boolean },
) {
  if (filter.platform && !filter.domains?.length) {
    throw new Error("Platform filter required");
  }
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const shouldCharge = opts?.charge !== false;
  if (shouldCharge) await chargeMailLookup(userId);
  const locked = Boolean(filter.domains?.length);
  let accessToken = "";
  let listed;
  try {
    accessToken = await getGmailAccessToken(user);
    listed = await listJobMail(
    accessToken,
    {
      after: filter.after,
      before: filter.before,
      domains: filter.domains,
      locked,
      terms: filter.focus ? [...filter.focus.needles, ...filter.focus.related] : undefined,
      quiet: true,
    },
    SEARCH_CAP,
    );
  } catch (error) {
    if (shouldCharge) await refundCredits(userId, TASK_CREDITS.email_classify);
    throw error;
  }

  const headers = await mapPool(listed.ids, 10, async (id) => {
    try {
      return await getMessageHeaders(accessToken, id);
    } catch (error) {
      console.error("Gmail message failed", id, error);
      return null;
    }
  });
  const opened = headers.flatMap((message) => {
    if (!message) return [];
    if (locked && filter.domains && !fromMatchesDomains(message.from, filter.domains)) return [];
    const relevance = mailRelevance(message, filter.focus);
    if (relevance === "skip") return [];
    const bucket = mailBucket(message.subject, message.snippet, message.autoSubmitted);
    const hit = roleAtCompany(message.subject);
    return [
      {
        messageId: message.id,
        subject: message.subject,
        from: message.from,
        summary: bucket === "invite" ? "Invite" : bucket === "applied" ? "Applied" : bucket === "task" ? "Task" : bucket === "auto_reply" ? "Auto-reply" : "Alert",
        company: hit?.company ?? null,
        role: hit?.role ?? null,
        place: hit?.place ?? null,
        platform: platformLabel(message.from),
        date: message.date,
        relevance,
        label: bucket,
      },
    ];
  });
  const exact = opened.filter((item) => item.relevance === "exact");
  const related = opened.filter((item) => item.relevance === "related");
  const dropped = headers.filter(Boolean).length - opened.length;
  if (!opened.length) console.info("Gmail job search returned 0", listed.query);
  else if (dropped > 0) console.info("Gmail job search dropped other senders", { query: listed.query, dropped });
  const mailAt = nextBoardMailAt(
    user.boardMailAt,
    headers.flatMap((message) => (message ? [{ from: message.from, date: message.date }] : [])),
  );
  if (mailAt) {
    user.boardMailAt = mailAt;
    user.markModified("boardMailAt");
    await user.save();
  }

  const mail_results = buildMailResults({
    label: filter.label,
    platform: filter.platform,
    topic: filter.focus?.topic,
    keywords: filter.focus?.needles,
    relatedLabel: filter.focus?.relatedLabel,
    rows: opened.map((item) => ({
      id: item.messageId,
      subject: item.subject,
      from: item.from,
      date: item.date,
      relevance: item.relevance,
      bucket: item.label,
    })),
  });
  const summary = mailResultsSummary(mail_results);
  const digest = await Digest.create({
    userId,
    kind: "mail",
    summary,
    items: [...exact, ...related].slice(0, 12),
    mailResults: mail_results,
    emailed: false,
  });
  return { id: String(digest._id), summary, items: [...exact, ...related].slice(0, 12), mail_results };
}

export async function searchCompanyMail(
  userId: string,
  filter: { after: Date; before?: Date; label: string; companies: CompanyAsk[] },
  opts?: { charge?: boolean },
) {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const shouldCharge = opts?.charge !== false;
  if (shouldCharge) await chargeMailLookup(userId);
  let accessToken = "";
  try {
    accessToken = await getGmailAccessToken(user);
  } catch (error) {
    if (shouldCharge) await refundCredits(userId, TASK_CREDITS.email_classify);
    throw error;
  }
  const query = companyMailQuery({ after: filter.after, before: filter.before, companies: filter.companies });
  let listed;
  try {
    listed = await listByQuery(accessToken, query, SEARCH_CAP);
  } catch (error) {
    if (shouldCharge) await refundCredits(userId, TASK_CREDITS.email_classify);
    throw error;
  }
  const headers = await mapPool(listed.ids, 10, async (id) => {
    try {
      return await getMessageHeaders(accessToken, id);
    } catch (error) {
      console.error("Gmail message failed", id, error);
      return null;
    }
  });
  const opened = headers.flatMap((message) => {
    if (!message || !matchesCompany(message, filter.companies)) return [];
    const kind = companyMailKind(message);
    const tagged = mailBucket(message.subject, message.snippet, message.autoSubmitted);
    const bucket: "applied" | "invite" | "alert" | "product" | "task" | "auto_reply" =
      tagged === "auto_reply" || tagged === "task" ? tagged : kind === "product" ? "product" : tagged;
    const hit = kind === "product" ? null : roleAtCompany(message.subject);
    return [
      {
        messageId: message.id,
        subject: message.subject,
        from: message.from,
        summary: bucket === "invite" ? "Invite" : bucket === "applied" ? "Applied" : bucket === "product" ? "Product" : bucket === "task" ? "Task" : bucket === "auto_reply" ? "Auto-reply" : "Alert",
        company: hit?.company ?? null,
        role: hit?.role ?? null,
        place: hit?.place ?? null,
        platform: platformLabel(message.from),
        date: message.date,
        relevance: kind === "product" ? ("related" as const) : ("exact" as const),
        label: bucket,
      },
    ];
  });
  if (!opened.length) console.info("Gmail company search returned 0", listed.query);
  const mail_results = buildMailResults({
    label: filter.label,
    companies: filter.companies.map((company) => company.name),
    rows: opened.map((item) => ({
      id: item.messageId,
      subject: item.subject,
      from: item.from,
      date: item.date,
      relevance: item.relevance,
      bucket: item.label,
    })),
  });
  const summary = mailResultsSummary(mail_results);
  const digest = await Digest.create({
    userId,
    kind: "mail",
    summary,
    items: opened.slice(0, 12),
    mailResults: mail_results,
    emailed: false,
  });
  return { id: String(digest._id), summary, items: opened.slice(0, 12), mail_results };
}

/** Sends a saved digest to the signed-in user. The recipient is never taken from the model. */
export async function sendDigestToSelf(userId: string, digestId: string) {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  const digest = await Digest.findOne({ _id: digestId, userId, kind: "mail" });
  if (!digest) throw new Error("Digest not found");
  const to = user.gmail?.email || user.email;
  const lines = [digest.summary, ""];
  for (const item of digest.items ?? []) {
    const row = item as { label?: string; company?: string; role?: string; subject?: string };
    lines.push(`- ${row.label ?? "other"}: ${row.company ?? "Unknown company"} — ${row.role ?? "unknown role"} (${row.subject ?? ""})`);
  }
  const accessToken = await getGmailAccessToken(user);
  const raw = encodeRawMessage({
    from: to,
    to,
    subject: `${APP_NAME} digest — ${new Date().toLocaleString("en-IN", { timeZone: user.timezone })}`,
    body: lines.join("\n"),
  });
  await sendGmailMessage(accessToken, raw);
  digest.emailed = true;
  await digest.save();
  return { id: String(digest._id), emailed: true };
}
