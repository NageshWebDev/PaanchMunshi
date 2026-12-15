import { botName, isBotId, type BotId } from "@/lib/bots";

export const PANCHAYAT_LIMIT = 30;

export const PANCHAYAT_EMPTY = "Nothing finished yet.";

export type PanchayatItem = {
  id: string;
  botId: BotId;
  message: string;
  detail: string;
  at: string;
  href: string | null;
};

export type PanchayatEvent = {
  id: string;
  type: string;
  sourceBot: string;
  applicationId?: string | null;
  payload?: unknown;
  createdAt?: Date | string | null;
};

function textOf(payload: unknown, key: string) {
  if (!payload || typeof payload !== "object" || !(key in payload)) return "";
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : "";
}

function place(payload: unknown) {
  const company = textOf(payload, "company");
  const role = textOf(payload, "role");
  if (company && role) return `${company} · ${role}`;
  return company || role;
}

function subjectOf(payload: unknown) {
  const subject = textOf(payload, "subject").replace(/^re:\s*/i, "");
  return subject;
}

export function panchayatMessage(type: string, sourceBot: string, payload: unknown) {
  const who = botName(sourceBot);
  const where = place(payload);
  const subject = subjectOf(payload);
  const company = textOf(payload, "company");
  const role = textOf(payload, "role");
  if (type === "application.filled" && company && role) return `${who} applied to ${role} @ ${company}`;
  const base =
    type === "draft.created"
      ? `${who} drafted a reply`
      : type === "resume.tailored"
        ? `${who} tailored a resume`
        : type === "application.filled"
          ? `${who} filled an application`
          : type === "followup.logged"
            ? `${who} logged a follow-up`
            : type === "application.logged"
              ? `${who} logged an application`
              : type === "application.updated"
                ? `${who} updated an application`
                : type === "interview.detected"
                  ? `${who} spotted an interview`
                  : type === "rejection.detected"
                    ? `${who} filed a rejection`
                    : type === "setup.done"
                      ? setupMessage(who, textOf(payload, "step"))
                      : "";
  if (!base) return "";
  const extra = type === "draft.created" ? subject : where;
  return extra ? `${base} — ${extra}` : base;
}

function setupMessage(who: string, step: string) {
  if (step === "gmail") return `${who} connected Gmail`;
  if (step === "resume") return `${who} saved your resume`;
  if (step === "review") return `${who} reviewed your hunt profile`;
  return "";
}

export function panchayatDetail(type: string, payload: unknown) {
  const where = place(payload);
  const subject = subjectOf(payload);
  const step = textOf(payload, "step");
  if (type === "setup.done" && step === "gmail") {
    return "Your inbox is connected. Daakiya can read mail and draft replies. Nothing is sent until you click.";
  }
  if (type === "setup.done" && step === "resume") {
    return "Darzi read the file and filled your hunt profile. Review it before the crew uses it.";
  }
  if (type === "setup.done" && step === "review") {
    return "The hunt profile is confirmed. The crew will use what you kept.";
  }
  if (type === "draft.created") {
    return subject
      ? `A reply to ${subject} is waiting for you to approve. Nothing is sent until you click.`
      : "The reply is waiting for you to approve. Nothing is sent until you click.";
  }
  if (type === "resume.tailored") {
    return where
      ? `The draft is tailored for ${where}. Darzi did not invent any facts.`
      : "The draft matches the job. Darzi did not invent any facts.";
  }
  if (type === "application.filled") {
    return where
      ? `${where} is on your tracker. Credits are charged only for this confirmed apply.`
      : "The site confirmed Applied. The job is on your tracker.";
  }
  if (type === "followup.logged") {
    return where ? `A follow-up for ${where} is on the tracker.` : "A follow-up is on the tracker.";
  }
  if (type === "application.logged") {
    return where ? `${where} is on your tracker.` : "The application is on your tracker.";
  }
  if (type === "application.updated") {
    return where ? `${where} has the latest status on the tracker.` : "The tracker row has the latest status.";
  }
  if (type === "interview.detected") {
    return where
      ? `An interview for ${where} is on the calendar. Prep notes arrive in a later update.`
      : "An interview is on the calendar. Prep notes arrive in a later update.";
  }
  if (type === "rejection.detected") {
    return where ? `${where} is marked rejected on the tracker.` : "The application is marked rejected on the tracker.";
  }
  return "";
}

export function panchayatHref(type: string, sourceBot: BotId, applicationId?: string | null, payload?: unknown) {
  if (type === "setup.done") {
    const step = textOf(payload, "step");
    if (step === "gmail") return "/desk?bot=mail";
    if (step === "resume" || step === "review") return "/desk/profile";
    return null;
  }
  if (
    applicationId &&
    (type === "application.logged" ||
      type === "application.updated" ||
      type === "followup.logged" ||
      type === "interview.detected" ||
      type === "rejection.detected")
  ) {
    return `/desk/tracker#app-${applicationId}`;
  }
  if (sourceBot === "mail") return "/desk?bot=mail";
  if (sourceBot === "resume") return "/desk?bot=resume";
  if (sourceBot === "apply") return "/desk?bot=apply";
  if (sourceBot === "tracker") return "/desk?bot=tracker";
  return null;
}

export function toPanchayatItem(event: PanchayatEvent): PanchayatItem | null {
  if (!isBotId(event.sourceBot) || !event.createdAt) return null;
  const message = panchayatMessage(event.type, event.sourceBot, event.payload);
  if (!message) return null;
  const at = event.createdAt instanceof Date ? event.createdAt.toISOString() : new Date(event.createdAt).toISOString();
  if (Number.isNaN(new Date(at).getTime())) return null;
  return {
    id: event.id,
    botId: event.sourceBot,
    message,
    detail: panchayatDetail(event.type, event.payload),
    at,
    href: panchayatHref(event.type, event.sourceBot, event.applicationId, event.payload),
  };
}
