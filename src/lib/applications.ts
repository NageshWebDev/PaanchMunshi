import { Application } from "@/lib/models";
import {
  isOpenApplicationStatus,
  nextStatus,
  statusFromEmailLabel,
  type ApplicationStatus,
  type EmailLabel,
  type Platform,
} from "@/lib/plans";

export function matchKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Clear acknowledgement that this candidate's application was received / is under review. */
export function isApplicationReceivedAck(text: string) {
  return /\b(application (has been |was )?received|we (have )?received your application|thanks for applying|thank you for (your )?application|thank you for applying|your application is (being )?reviewed|under review|successfully applied|application submitted|we (are|have started) reviewing)\b/i.test(
    text,
  );
}

export async function findApplication(userId: string, company: string, role: string) {
  return Application.findOne({
    userId,
    companyKey: matchKey(company),
    roleKey: matchKey(role),
  });
}

export async function findOpenApplicationsAtCompany(userId: string, company: string) {
  const rows = await Application.find({
    userId,
    companyKey: matchKey(company),
    status: { $nin: ["rejected", "withdrawn"] },
  }).lean();
  return rows.map((row) => ({
    id: String(row._id),
    company: row.company as string,
    role: row.role as string,
    status: row.status as ApplicationStatus,
    latestMailDate: latestMailHistoryDate(row.history as HistoryEntry[] | undefined),
  }));
}

export type HistoryEntry = {
  at?: Date;
  status?: string;
  note?: string;
  source?: string;
  mailId?: string;
  mailDate?: Date;
};

/** Latest mailDate from mail-sourced history only (manual/user/extension ignored). */
export function latestMailHistoryDate(history: HistoryEntry[] | undefined | null): Date | null {
  let latest: Date | null = null;
  for (const entry of history ?? []) {
    if (entry.source !== "mail" || !entry.mailDate) continue;
    const when = entry.mailDate instanceof Date ? entry.mailDate : new Date(entry.mailDate);
    if (Number.isNaN(when.getTime())) continue;
    if (!latest || when > latest) latest = when;
  }
  return latest;
}

export type MailApplicationDecision =
  | { action: "skip"; reason: string }
  | { action: "upsert"; status: ApplicationStatus };

/**
 * Face 1 creation gates: decide whether mail should create/update an Application.
 * Rejection with no existing row is skipped here; Face 1B turns it into a proposal.
 */
export function decideMailApplicationGate(input: {
  label: EmailLabel;
  company: string | null | undefined;
  role: string | null | undefined;
  confidence: number;
  summary?: string | null;
  subject?: string | null;
  hasExisting: boolean;
}): MailApplicationDecision {
  if (input.label === "other") return { action: "skip", reason: "label_other" };

  const company = input.company?.trim() || "";
  if (!company) return { action: "skip", reason: "no_company" };

  const status = statusFromEmailLabel(input.label);
  if (!status) return { action: "skip", reason: "no_status" };

  const role = input.role?.trim() || "";

  if (input.label === "update") {
    if (input.hasExisting) return { action: "upsert", status };
    if (!role) return { action: "skip", reason: "update_no_row_missing_role" };
    if (input.confidence < 0.8) return { action: "skip", reason: "update_no_row_low_confidence" };
    const ackText = `${input.subject ?? ""}\n${input.summary ?? ""}`;
    if (!isApplicationReceivedAck(ackText)) return { action: "skip", reason: "update_no_row_not_ack" };
    return { action: "upsert", status: "applied" };
  }

  if (input.label === "rejection") {
    if (input.hasExisting) return { action: "upsert", status };
    // Face 1B: mail-check turns this into an "Add as rejected?" proposal.
    return { action: "skip", reason: "rejection_no_row" };
  }

  // invite / interview — create or update as today (still need a role).
  if (!role) return { action: "skip", reason: "missing_role" };
  return { action: "upsert", status };
}

export async function decideMailApplication(input: {
  userId: string;
  label: EmailLabel;
  company: string | null | undefined;
  role: string | null | undefined;
  confidence: number;
  summary?: string | null;
  subject?: string | null;
}): Promise<MailApplicationDecision> {
  const company = input.company?.trim() || "";
  const role = input.role?.trim() || "";
  const existing = company && role ? await findApplication(input.userId, company, role) : null;
  return decideMailApplicationGate({
    label: input.label,
    company: input.company,
    role: input.role,
    confidence: input.confidence,
    summary: input.summary,
    subject: input.subject,
    hasExisting: Boolean(existing),
  });
}

/**
 * Run the Application write for a gated decision.
 * Caller must mark ProcessedMail only when markProcessed is true (failed write leaves mail unprocessed).
 */
export async function commitMailApplicationWrite<T>(
  decision: MailApplicationDecision | { action: "skip" | "propose" | "auto" | "auto_create"; reason?: string },
  write: () => Promise<T>,
): Promise<{ markProcessed: boolean; result: T | null; reason?: string }> {
  if (decision.action === "skip") {
    return { markProcessed: true, result: null, reason: "reason" in decision ? decision.reason : undefined };
  }
  try {
    const result = await write();
    return { markProcessed: true, result };
  } catch {
    return { markProcessed: false, result: null };
  }
}

export async function upsertApplication(input: {
  userId: string;
  company: string;
  role: string;
  platform: Platform;
  link?: string;
  dateApplied?: Date;
  status: ApplicationStatus;
  note: string;
  source: "manual" | "mail" | "extension" | "user";
  mailId?: string;
  mailDate?: Date;
  /** When true, set status as given (manual override / confirmed proposal). */
  bypassNextStatus?: boolean;
  applicationId?: string;
}) {
  const companyKey = matchKey(input.company);
  const roleKey = matchKey(input.role);
  const existing = input.applicationId
    ? await Application.findOne({ _id: input.applicationId, userId: input.userId })
    : await Application.findOne({
        userId: input.userId,
        companyKey,
        roleKey,
      });

  const historyEntry = {
    at: new Date(),
    status: input.status as string,
    note: input.note,
    source: input.source,
    ...(input.mailId ? { mailId: input.mailId } : {}),
    ...(input.mailDate ? { mailDate: input.mailDate } : {}),
  };

  if (!existing) {
    historyEntry.status = input.status;
    return Application.create({
      userId: input.userId,
      company: input.company.trim(),
      role: input.role.trim(),
      companyKey,
      roleKey,
      platform: input.platform,
      link: input.link ?? "",
      dateApplied: input.dateApplied ?? new Date(),
      status: input.status,
      notes: input.note.slice(0, 8000),
      source: input.source === "user" ? "manual" : input.source === "mail" ? "mail" : input.source === "extension" ? "extension" : "manual",
      history: [historyEntry],
    });
  }

  // Stale mail: ignore if older than latest mail-sourced history.
  if (input.source === "mail" && input.mailDate) {
    const latest = latestMailHistoryDate(existing.history as HistoryEntry[]);
    if (latest && input.mailDate < latest) {
      return existing;
    }
  }

  const status = input.bypassNextStatus
    ? input.status
    : nextStatus(existing.status as ApplicationStatus, input.status);
  existing.status = status;
  if (input.link && !existing.link) existing.link = input.link;
  const line = input.note.trim();
  if (line) {
    existing.notes = `${existing.notes}\n\n${line}`.trim().slice(-8000);
  }
  existing.history.push({
    ...historyEntry,
    status,
  });
  await existing.save();
  return existing;
}

/** Manual override: any status, bypasses nextStatus, source user. */
export async function setApplicationStatusUser(input: {
  userId: string;
  applicationId: string;
  status: ApplicationStatus;
  note?: string;
}) {
  const doc = await Application.findOne({ _id: input.applicationId, userId: input.userId });
  if (!doc) return null;
  doc.status = input.status;
  doc.history.push({
    at: new Date(),
    status: input.status,
    note: input.note ?? "Status updated",
    source: "user",
  });
  await doc.save();
  return doc;
}

export function serializeApplication(doc: {
  _id: { toString(): string };
  company: string;
  role: string;
  platform: string;
  link?: string | null;
  dateApplied?: Date | null;
  status: string;
  notes?: string | null;
  source?: string | null;
  updatedAt?: Date;
  createdAt?: Date;
}) {
  return {
    id: String(doc._id),
    company: doc.company,
    role: doc.role,
    platform: doc.platform,
    link: doc.link ?? "",
    dateApplied: (doc.dateApplied ?? new Date()).toISOString(),
    status: doc.status,
    notes: doc.notes ?? "",
    source: doc.source ?? "manual",
    updatedAt: (doc.updatedAt ?? new Date()).toISOString(),
  };
}

export { isOpenApplicationStatus };
