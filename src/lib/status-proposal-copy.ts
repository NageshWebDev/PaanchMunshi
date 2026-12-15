import type { ApplicationStatus } from "@/lib/plans";

export function proposalTitle(input: {
  company: string;
  role: string;
  proposedStatus: ApplicationStatus | string;
  mode: "add" | "update" | "reopen" | "pick";
}) {
  const who = `${input.company} · ${input.role || "role"}`;
  const status = String(input.proposedStatus).replaceAll("_", " ");
  if (input.mode === "add") return `Add ${who} as ${status}?`;
  if (input.mode === "reopen") return `Reopen ${who} as ${status}?`;
  if (input.mode === "pick") return `Which ${input.company} row is this ${status} for?`;
  if (input.proposedStatus === "rejected") return `Mark ${who} as rejected?`;
  return `Mark ${who} as ${status}?`;
}

export function proposalNoLabel(input: {
  proposedStatus?: string;
  mode?: "add" | "update" | "reopen" | "pick";
}) {
  if (input.proposedStatus === "rejected") return "Not a rejection";
  if (input.mode === "reopen") return "Keep rejected";
  if (input.mode === "add") return "Don't add";
  return "No";
}
