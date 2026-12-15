import type { BotId } from "@/lib/bots";

export type ChipTone = "success" | "warning" | "muted";

export type CrewChip = {
  label: string;
  tone: ChipTone;
};

export function dayPart(now: Date) {
  const hour = now.getHours();
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export function greetingName(name: string, email: string) {
  const word = name.trim().split(/\s+/)[0];
  if (word) return word;
  const local = email.split("@")[0]?.trim();
  return local || "there";
}

export function greetingTitle(name: string, email: string, now: Date) {
  return `Good ${dayPart(now)}, ${greetingName(name, email)}`;
}

export function setupHint(done: number, total = 5) {
  const remaining = total - done;
  if (done >= 2 && done <= 3) {
    return `Almost there. ${remaining} more steps and your crew is fully set up.`;
  }
  if (done === 4) return "One step left.";
  return "Takes about 5 minutes. After that, your bots can read your inbox, tailor your resume and fill application forms for you.";
}

export function greetingSubheading(setupOpen: boolean) {
  return setupOpen
    ? "Your crew is ready. Finish setup to get the most out of it."
    : "Your crew is ready. Pick a bot to get started.";
}

export function crewChip(
  id: BotId,
  input: { gmail: boolean; resume: boolean; extension: boolean },
): CrewChip {
  if (id === "interview") return { label: "Coming soon", tone: "muted" };
  if (id === "mail") return input.gmail ? ready : { label: "Needs Gmail", tone: "warning" };
  if (id === "resume") return input.resume ? ready : { label: "Add resume", tone: "warning" };
  if (id === "apply") return input.extension ? ready : { label: "Install extension", tone: "warning" };
  return ready;
}

const ready: CrewChip = { label: "Ready", tone: "success" };
