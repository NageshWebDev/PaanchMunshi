export const PLANS = {
  free: { label: "Free", monthlyCredits: 50, price: "\u20B90" },
  pro: { label: "Pro", monthlyCredits: 500, price: "\u20B9299/mo" },
  premium: { label: "Premium", monthlyCredits: 2000, price: "\u20B9599/mo" },
} as const;

export type PlanId = keyof typeof PLANS;

export const TASK_CREDITS = {
  email_classify: 1,
  email_extract: 1,
  email_draft: 2,
  resume_parse: 3,
  resume_tailor: 5,
  form_answer: 1,
  weekly_summary: 2,
  // Chat with Daakiya. Drafts still cost email_draft. This turn does not.
  mail_chat: 0,
} as const;

/** Credits charged once, only after Naukri confirms Applied. */
export const APPLY_CREDIT_COST = 2;

export type LlmTask = keyof typeof TASK_CREDITS;

/** Visitor-facing costs. These point at TASK_CREDITS so the page cannot drift. */
export const CREDIT_COSTS = {
  mailDraft: TASK_CREDITS.email_draft,
  resumeTailor: TASK_CREDITS.resume_tailor,
} as const;

export const APPLICATION_STATUSES = [
  "saved",
  "applied",
  "recruiter_outreach",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const PLATFORMS = ["linkedin", "naukri", "instahyre", "other"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const EMAIL_LABELS = [
  "invite",
  "update",
  "rejection",
  "interview",
  "other",
] as const;

export type EmailLabel = (typeof EMAIL_LABELS)[number];

export const FOLLOW_UP_AFTER_DAYS = 7;
export const MAX_MAIL_TIMES = 10;
export const DEFAULT_MAIL_TIMES = ["08:00", "20:00"];
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export const STATUS_RANK: Record<ApplicationStatus, number> = {
  saved: 0,
  applied: 1,
  recruiter_outreach: 2,
  interview: 3,
  offer: 4,
  rejected: 5,
  withdrawn: 5,
};

/** Rows still in play for company matching (Face 1B). */
export function isOpenApplicationStatus(status: ApplicationStatus) {
  return status !== "rejected" && status !== "withdrawn";
}

/**
 * True when nextStatus would accept incoming as a non-terminal forward (or same-rank) move.
 * Rejections and reopen-from-rejected are never automatic.
 */
export function isForwardMove(current: ApplicationStatus, incoming: ApplicationStatus) {
  if (incoming === "rejected") return false;
  if (current === "rejected" || current === "withdrawn") return false;
  if (current === "offer" && incoming !== "offer") return false;
  const next = nextStatus(current, incoming);
  return next === incoming && STATUS_RANK[incoming] >= STATUS_RANK[current];
}

export function statusFromEmailLabel(label: EmailLabel): ApplicationStatus | null {
  switch (label) {
    case "invite":
      return "recruiter_outreach";
    case "update":
      return "applied";
    case "rejection":
      return "rejected";
    case "interview":
      return "interview";
    default:
      return null;
  }
}

/** Move the tracker forward. Rejection wins. Updates never downgrade an interview or offer. */
export function nextStatus(
  current: ApplicationStatus | null,
  incoming: ApplicationStatus,
): ApplicationStatus {
  if (!current) return incoming;
  if (incoming === "rejected") return "rejected";
  if (current === "rejected" || current === "withdrawn" || current === "offer") {
    return current;
  }
  return STATUS_RANK[incoming] >= STATUS_RANK[current] ? incoming : current;
}

export function platformFromAddress(from: string): Platform {
  const value = from.toLowerCase();
  if (value.includes("linkedin")) return "linkedin";
  if (value.includes("naukri")) return "naukri";
  if (value.includes("instahyre")) return "instahyre";
  return "other";
}
