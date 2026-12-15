import { matchKey, upsertApplication } from "@/lib/applications";
import { emitEvent } from "@/lib/events";
import { Application, BotTask } from "@/lib/models";
import {
  isForwardMove,
  isOpenApplicationStatus,
  platformFromAddress,
  type ApplicationStatus,
  type EmailLabel,
  type Platform,
} from "@/lib/plans";
import { proposalTitle } from "@/lib/status-proposal-copy";

export { proposalNoLabel, proposalTitle } from "@/lib/status-proposal-copy";

export const STATUS_PROPOSAL_TYPE = "status_proposal" as const;
export const STATUS_PROPOSAL_GROUP_TYPE = "status_proposal_group" as const;
export const PROPOSAL_TTL_DAYS = 30;
export const PROPOSAL_FLOOD_LIMIT = 3;

export type StatusProposalPayload = {
  applicationId?: string;
  candidateIds?: string[];
  company: string;
  role: string;
  proposedStatus: ApplicationStatus;
  /** Status observed when the proposal was created (for stale checks). */
  fromStatus?: ApplicationStatus;
  mailId: string;
  mailDate: string;
  label: EmailLabel;
  confidence: number;
  from?: string;
  subject?: string;
  mode: "add" | "update" | "reopen" | "pick";
};

export type MatchedApplication = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  latestMailDate?: Date | null;
};

export type LedgerMailDecision =
  | { action: "skip"; reason: string }
  | {
      action: "auto";
      applicationId: string;
      status: ApplicationStatus;
    }
  | {
      action: "auto_create";
      status: ApplicationStatus;
    }
  | {
      action: "propose";
      title: string;
      detail: string;
      payload: StatusProposalPayload;
    };

function roleConsistent(appRole: string, mailRole: string) {
  if (!mailRole.trim()) return false;
  return matchKey(appRole) === matchKey(mailRole);
}

/**
 * Face 1B: after Part A gates, decide auto apply vs proposal.
 * `partA` is the Part A upsert intent (or rejection_no_row create intent).
 */
export function decideLedgerMailAction(input: {
  label: EmailLabel;
  company: string;
  role: string;
  confidence: number;
  proposedStatus: ApplicationStatus;
  mailId: string;
  mailDate: Date;
  from?: string;
  subject?: string;
  /** Open rows at this companyKey (rejected/withdrawn excluded). */
  openAtCompany: MatchedApplication[];
  /** Exact company+role match, including rejected (for reopen). */
  exactMatch: MatchedApplication | null;
  /** Part A would create a new row (invite/interview/ack update with no row). */
  createNew: boolean;
}): LedgerMailDecision {
  const company = input.company.trim();
  const role = input.role.trim();
  const mailDateIso = input.mailDate.toISOString();
  const basePayload = {
    company,
    role,
    proposedStatus: input.proposedStatus,
    mailId: input.mailId,
    mailDate: mailDateIso,
    label: input.label,
    confidence: input.confidence,
    from: input.from,
    subject: input.subject,
  };

  // Stale mail vs latest MAIL-sourced history on the exact row.
  if (input.exactMatch?.latestMailDate && input.mailDate < input.exactMatch.latestMailDate) {
    return { action: "skip", reason: "stale_mail_date" };
  }

  // Rejection with no matching row → add proposal.
  if (input.label === "rejection" && !input.exactMatch) {
    const payload: StatusProposalPayload = { ...basePayload, mode: "add" };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  // Interview/offer-bound status on a rejected exact row → reopen proposal.
  if (
    input.exactMatch &&
    input.exactMatch.status === "rejected" &&
    (input.proposedStatus === "interview" || input.proposedStatus === "offer")
  ) {
    const payload: StatusProposalPayload = {
      ...basePayload,
      applicationId: input.exactMatch.id,
      fromStatus: input.exactMatch.status,
      mode: "reopen",
    };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  // Rejection (or any terminal/downgrade) on an existing row → always propose.
  if (input.exactMatch && input.proposedStatus === "rejected") {
    const payload: StatusProposalPayload = {
      ...basePayload,
      applicationId: input.exactMatch.id,
      fromStatus: input.exactMatch.status,
      mode: "update",
    };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  // Ambiguous: more than one open row at company, or role does not match the single open row.
  const open = input.openAtCompany;
  if (open.length > 1) {
    const payload: StatusProposalPayload = {
      ...basePayload,
      candidateIds: open.map((row) => row.id),
      fromStatus: open[0]?.status,
      mode: "pick",
    };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  if (open.length === 1 && role && !roleConsistent(open[0].role, role)) {
    const payload: StatusProposalPayload = {
      ...basePayload,
      candidateIds: [open[0].id],
      applicationId: open[0].id,
      fromStatus: open[0].status,
      mode: "pick",
    };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  // Creating a new row (Part A invite/interview/ack) when no open company row conflicts.
  if (input.createNew && !input.exactMatch) {
    if (input.confidence < 0.7) {
      const payload: StatusProposalPayload = { ...basePayload, mode: "add" };
      return {
        action: "propose",
        title: proposalTitle(payload),
        detail: [input.from, input.subject].filter(Boolean).join(" · "),
        payload,
      };
    }
    return { action: "auto_create", status: input.proposedStatus };
  }

  const target = input.exactMatch ?? (open.length === 1 ? open[0] : null);
  if (!target) {
    if (input.createNew) return { action: "auto_create", status: input.proposedStatus };
    return { action: "skip", reason: "no_target_row" };
  }

  // Rejected exact match for non-reopen statuses already handled; withdrawn stays put.
  if (target.status === "withdrawn") {
    return { action: "skip", reason: "withdrawn_row" };
  }

  if (input.confidence < 0.7) {
    const payload: StatusProposalPayload = {
      ...basePayload,
      applicationId: target.id,
      fromStatus: target.status,
      mode: "update",
    };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  if (!isOpenApplicationStatus(target.status) && target.status !== "rejected") {
    return { action: "skip", reason: "closed_row" };
  }

  if (!isForwardMove(target.status, input.proposedStatus)) {
    const payload: StatusProposalPayload = {
      ...basePayload,
      applicationId: target.id,
      fromStatus: target.status,
      mode: target.status === "rejected" ? "reopen" : "update",
    };
    return {
      action: "propose",
      title: proposalTitle(payload),
      detail: [input.from, input.subject].filter(Boolean).join(" · "),
      payload,
    };
  }

  // Auto: forward, high confidence, exactly one open company match, role consistent.
  if (open.length === 1 && roleConsistent(open[0].role, role) && open[0].id === target.id) {
    return { action: "auto", applicationId: target.id, status: input.proposedStatus };
  }

  // Exact role match exists and is the sole open company row path already covered.
  if (input.exactMatch && open.length <= 1) {
    return { action: "auto", applicationId: input.exactMatch.id, status: input.proposedStatus };
  }

  const payload: StatusProposalPayload = {
    ...basePayload,
    applicationId: target.id,
    fromStatus: target.status,
    mode: "update",
  };
  return {
    action: "propose",
    title: proposalTitle(payload),
    detail: [input.from, input.subject].filter(Boolean).join(" · "),
    payload,
  };
}

export async function expireStaleStatusProposals(userId: string, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - PROPOSAL_TTL_DAYS);
  const result = await BotTask.updateMany(
    {
      userId,
      type: { $in: [STATUS_PROPOSAL_TYPE, STATUS_PROPOSAL_GROUP_TYPE] },
      status: "open",
      createdAt: { $lte: cutoff },
    },
    { $set: { status: "dismissed", "payload.expired": true } },
  );
  return result.modifiedCount ?? 0;
}

/** One open proposal per mailId (covers singles and items inside groups). */
export async function findOpenProposalForMail(userId: string, mailId: string) {
  const single = await BotTask.findOne({
    userId,
    type: STATUS_PROPOSAL_TYPE,
    status: "open",
    "payload.mailId": mailId,
  });
  if (single) return single;
  return BotTask.findOne({
    userId,
    type: STATUS_PROPOSAL_GROUP_TYPE,
    status: "open",
    "payload.items.mailId": mailId,
  });
}

export async function createStatusProposals(
  userId: string,
  proposals: Array<{ title: string; detail: string; payload: StatusProposalPayload }>,
) {
  if (!proposals.length) return { created: 0, grouped: false, taskIds: [] as string[] };

  const fresh: typeof proposals = [];
  for (const item of proposals) {
    const existing = await findOpenProposalForMail(userId, item.payload.mailId);
    if (existing) continue;
    fresh.push(item);
  }
  if (!fresh.length) return { created: 0, grouped: false, taskIds: [] as string[] };

  if (fresh.length > PROPOSAL_FLOOD_LIMIT) {
    const task = await BotTask.create({
      userId,
      bot: "tracker",
      type: STATUS_PROPOSAL_GROUP_TYPE,
      title: `${fresh.length} possible changes to review`,
      detail: "Expand to confirm each one.",
      payload: {
        items: fresh.map((item) => ({
          title: item.title,
          detail: item.detail,
          ...item.payload,
        })),
      },
      dueAt: new Date(),
    });
    return { created: 1, grouped: true, taskIds: [String(task._id)] };
  }

  const taskIds: string[] = [];
  for (const item of fresh) {
    const task = await BotTask.create({
      userId,
      bot: "tracker",
      type: STATUS_PROPOSAL_TYPE,
      title: item.title,
      detail: item.detail,
      payload: item.payload,
      applicationId: item.payload.applicationId || undefined,
      dueAt: new Date(),
    });
    taskIds.push(String(task._id));
  }
  return { created: taskIds.length, grouped: false, taskIds };
}

export function serializeProposalTask(task: {
  _id: { toString(): string };
  type: string;
  title: string;
  detail?: string | null;
  status: string;
  payload?: Record<string, unknown> | null;
  applicationId?: { toString(): string } | null;
  createdAt?: Date;
}) {
  const payload = (task.payload ?? {}) as Partial<StatusProposalPayload> & {
    items?: Array<StatusProposalPayload & { title?: string; detail?: string }>;
  };
  return {
    id: String(task._id),
    type: task.type,
    title: task.title,
    detail: task.detail ?? "",
    status: task.status,
    applicationId: task.applicationId ? String(task.applicationId) : "",
    createdAt: (task.createdAt ?? new Date()).toISOString(),
    payload: {
      applicationId: payload.applicationId,
      candidateIds: payload.candidateIds,
      company: payload.company,
      role: payload.role,
      proposedStatus: payload.proposedStatus,
      fromStatus: payload.fromStatus,
      mailId: payload.mailId,
      mailDate: payload.mailDate,
      label: payload.label,
      confidence: payload.confidence,
      from: payload.from,
      subject: payload.subject,
      mode: payload.mode,
      items: payload.items,
    },
  };
}

export async function listOpenStatusProposals(userId: string) {
  await expireStaleStatusProposals(userId);
  const tasks = await BotTask.find({
    userId,
    type: { $in: [STATUS_PROPOSAL_TYPE, STATUS_PROPOSAL_GROUP_TYPE] },
    status: "open",
  })
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();
  return tasks.map((task) => serializeProposalTask(task as never));
}

export type ResolveProposalResult =
  | { ok: true; status: "done" | "dismissed"; applicationId?: string; message?: string }
  | { ok: false; error: string; statusCode: number };

function asProposalItem(
  raw: Record<string, unknown>,
): StatusProposalPayload & { title?: string; detail?: string } {
  return {
    applicationId: raw.applicationId ? String(raw.applicationId) : undefined,
    candidateIds: Array.isArray(raw.candidateIds) ? raw.candidateIds.map(String) : undefined,
    company: String(raw.company ?? ""),
    role: String(raw.role ?? ""),
    proposedStatus: raw.proposedStatus as ApplicationStatus,
    fromStatus: raw.fromStatus as ApplicationStatus | undefined,
    mailId: String(raw.mailId ?? ""),
    mailDate: String(raw.mailDate ?? ""),
    label: raw.label as EmailLabel,
    confidence: Number(raw.confidence ?? 0),
    from: raw.from ? String(raw.from) : undefined,
    subject: raw.subject ? String(raw.subject) : undefined,
    mode: (raw.mode as StatusProposalPayload["mode"]) || "update",
    title: raw.title ? String(raw.title) : undefined,
    detail: raw.detail ? String(raw.detail) : undefined,
  };
}

/**
 * Resolve a status proposal. On yes: re-fetch row; if changed since proposal, dismiss without applying.
 * Stores decision/label/confidence on the task. Never logs mail bodies.
 */
export async function resolveStatusProposal(input: {
  userId: string;
  taskId: string;
  decision: "yes" | "no";
  applicationId?: string;
  mailId?: string;
  platform?: Platform;
}): Promise<ResolveProposalResult> {
  const task = await BotTask.findOne({ _id: input.taskId, userId: input.userId, status: "open" });
  if (!task) return { ok: false, error: "Proposal not found.", statusCode: 404 };

  let item: StatusProposalPayload & { title?: string; detail?: string };
  let groupIndex = -1;

  if (task.type === STATUS_PROPOSAL_GROUP_TYPE) {
    const items = Array.isArray((task.payload as { items?: unknown[] })?.items)
      ? ((task.payload as { items: Record<string, unknown>[] }).items)
      : [];
    if (!input.mailId) return { ok: false, error: "mailId required for grouped proposals.", statusCode: 400 };
    groupIndex = items.findIndex((row) => String(row.mailId) === input.mailId);
    if (groupIndex < 0) return { ok: false, error: "Proposal item not found.", statusCode: 404 };
    item = asProposalItem(items[groupIndex]);
  } else if (task.type === STATUS_PROPOSAL_TYPE) {
    item = asProposalItem((task.payload ?? {}) as Record<string, unknown>);
  } else {
    return { ok: false, error: "Not a status proposal.", statusCode: 400 };
  }

  const recordDecision = {
    decision: input.decision,
    decidedAt: new Date().toISOString(),
    label: item.label,
    confidence: item.confidence,
  };

  if (input.decision === "no") {
    if (task.type === STATUS_PROPOSAL_GROUP_TYPE) {
      const payload = task.payload as { items: Record<string, unknown>[] };
      payload.items.splice(groupIndex, 1);
      task.payload = payload;
      task.markModified("payload");
      if (!payload.items.length) {
        task.status = "dismissed";
        task.payload = { ...payload, ...recordDecision };
      } else {
        task.payload = { ...payload, lastDecision: recordDecision };
      }
      await task.save();
      return { ok: true, status: "dismissed" };
    }
    task.status = "dismissed";
    task.payload = { ...(task.payload as object), ...recordDecision };
    task.markModified("payload");
    await task.save();
    return { ok: true, status: "dismissed" };
  }

  // yes
  const pickId = input.applicationId || item.applicationId;
  if ((item.mode === "pick" || (item.candidateIds && item.candidateIds.length > 1)) && !input.applicationId) {
    return { ok: false, error: "applicationId required to pick a row.", statusCode: 400 };
  }
  if (item.candidateIds?.length && pickId && !item.candidateIds.includes(pickId)) {
    return { ok: false, error: "applicationId is not a candidate for this proposal.", statusCode: 400 };
  }

  const mailDate = item.mailDate ? new Date(item.mailDate) : undefined;
  const note = `[${item.label}] confirmed · conf ${item.confidence.toFixed(2)}`;

  if (item.mode === "add" || (!pickId && item.mode === "add")) {
    const created = await upsertApplication({
      userId: input.userId,
      company: item.company,
      role: item.role || "Unknown role",
      platform: input.platform ?? platformFromAddress(item.from ?? ""),
      status: item.proposedStatus,
      note,
      source: "mail",
      mailId: item.mailId,
      mailDate,
      bypassNextStatus: true,
    });
    await emitEvent({
      userId: input.userId,
      type: "application.updated",
      sourceBot: "mail",
      targetBot: "tracker",
      applicationId: String(created._id),
      payload: { label: item.label, via: "proposal" },
    });
    await finishProposalTask(task, groupIndex, recordDecision, String(created._id));
    return { ok: true, status: "done", applicationId: String(created._id) };
  }

  if (!pickId) return { ok: false, error: "applicationId required.", statusCode: 400 };

  const row = await Application.findOne({ _id: pickId, userId: input.userId });
  if (!row) {
    await finishProposalTask(task, groupIndex, { ...recordDecision, stale: "deleted" }, undefined, "dismissed");
    return { ok: true, status: "dismissed", message: "This changed since, review it." };
  }

  const proposalMailDate = mailDate && !Number.isNaN(mailDate.getTime()) ? mailDate : null;
  const fromStatus = item.fromStatus;
  const statusStale = Boolean(fromStatus) && row.status !== fromStatus;
  const history = (row.history ?? []) as Array<{ source?: string; mailDate?: Date }>;
  const newerMail = history.some((entry) => {
    if (entry.source !== "mail" || !entry.mailDate || !proposalMailDate) return false;
    const when = entry.mailDate instanceof Date ? entry.mailDate : new Date(entry.mailDate);
    return when > proposalMailDate;
  });

  if (statusStale || newerMail) {
    await finishProposalTask(task, groupIndex, { ...recordDecision, stale: true }, undefined, "dismissed");
    return { ok: true, status: "dismissed", message: "This changed since, review it." };
  }

  const applied = await upsertApplication({
    userId: input.userId,
    applicationId: pickId,
    company: row.company,
    role: row.role,
    platform: (row.platform as Platform) || "other",
    status: item.proposedStatus,
    note,
    source: "mail",
    mailId: item.mailId,
    mailDate,
    bypassNextStatus: true,
  });

  await emitEvent({
    userId: input.userId,
    type: "application.updated",
    sourceBot: "mail",
    targetBot: "tracker",
    applicationId: String(applied._id),
    payload: { label: item.label, via: "proposal" },
  });

  await finishProposalTask(task, groupIndex, recordDecision, String(applied._id));
  return { ok: true, status: "done", applicationId: String(applied._id) };
}

async function finishProposalTask(
  task: InstanceType<typeof BotTask>,
  groupIndex: number,
  record: Record<string, unknown>,
  applicationId?: string,
  status: "done" | "dismissed" = "done",
) {
  if (task.type === STATUS_PROPOSAL_GROUP_TYPE && groupIndex >= 0) {
    const payload = task.payload as { items: Record<string, unknown>[] };
    payload.items.splice(groupIndex, 1);
    if (!payload.items.length) {
      task.status = status;
      task.payload = { ...payload, ...record, applicationId };
    } else {
      task.payload = { ...payload, lastDecision: record };
      task.status = "open";
    }
    task.markModified("payload");
    await task.save();
    return;
  }
  task.status = status;
  task.payload = { ...(task.payload as object), ...record, applicationId };
  if (applicationId) task.applicationId = applicationId as never;
  task.markModified("payload");
  await task.save();
}
