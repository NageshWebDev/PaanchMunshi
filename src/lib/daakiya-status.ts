/** Live loading lines for the Daakiya agent path. Picked in code — never by the LLM. */

export const DAAKIYA_STATUS_READING = "Reading your message…";
export const DAAKIYA_STATUS_WORKING = "Working on it…";

export function sanitizeStatusCompany(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f<>`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

export function statusFor(tool?: string | null, args?: Record<string, unknown> | null): string {
  if (!tool) return DAAKIYA_STATUS_READING;
  if (tool === "search_job_mail") {
    const company = sanitizeStatusCompany(args?.company);
    if (company) return `Checking mail from ${company}…`;
    const rawDays = args?.days;
    const days = typeof rawDays === "number" ? rawDays : typeof rawDays === "string" ? Number(rawDays) : NaN;
    if (Number.isFinite(days) && days > 0) return `Checking the last ${Math.floor(days)} days…`;
    return "Checking your job mail…";
  }
  if (tool === "get_mail") return "Opening that mail…";
  if (tool === "list_drafts") return "Pulling up your drafts…";
  if (tool === "propose_draft") return "Writing a draft…";
  return DAAKIYA_STATUS_WORKING;
}

/** Skip duplicate consecutive status lines. */
export function createStatusEmitter(onStatus?: (text: string) => void) {
  let last = "";
  return (text: string) => {
    if (!onStatus || !text || text === last) return;
    last = text;
    onStatus(text);
  };
}

export type DaakiyaNdjsonStatus = { type: "status"; text: string };
export type DaakiyaNdjsonError = { type: "error" };
export type DaakiyaNdjsonReply = {
  type: "reply";
  reply: string;
  mail_results?: unknown;
  mail_detail?: unknown;
  draft?: unknown;
  drafts?: unknown;
  credits?: number;
};

export type DaakiyaNdjsonEvent = DaakiyaNdjsonStatus | DaakiyaNdjsonError | DaakiyaNdjsonReply;

export function encodeNdjsonLine(event: DaakiyaNdjsonEvent) {
  return `${JSON.stringify(event)}\n`;
}

/** Parse NDJSON across chunk boundaries. Returns complete events and leftover buffer. */
export function consumeNdjsonChunks(buffer: string, chunk: string): { events: DaakiyaNdjsonEvent[]; rest: string } {
  const combined = `${buffer}${chunk}`;
  const parts = combined.split("\n");
  const rest = parts.pop() ?? "";
  const events: DaakiyaNdjsonEvent[] = [];
  for (const line of parts) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as DaakiyaNdjsonEvent;
      if (parsed && typeof parsed === "object" && "type" in parsed) events.push(parsed);
    } catch {
      // skip malformed lines
    }
  }
  return { events, rest };
}
