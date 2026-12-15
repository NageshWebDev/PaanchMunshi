import { BOTS, isBotId } from "@/lib/bots";

export const ACTIVITY_PATH = "/desk/roznamcha";
export const GREETING_PATH = "/desk/greeting";

export type SetupFacts = {
  gmail: boolean;
  resume: boolean;
  fullName: string;
  email: string;
  experience: { company?: string; title?: string }[];
  triedAction: boolean;
  hasApplication: boolean;
  jobSites: boolean;
};

export function isSetupCompleteFrom(input: SetupFacts) {
  const name = input.fullName.trim();
  const email = input.email.trim();
  const worked = input.experience.some((item) => item.company?.trim() || item.title?.trim());
  return Boolean(input.gmail && input.resume && name && email && worked && input.jobSites && input.triedAction && input.hasApplication);
}

export function homeAfterSetup() {
  return { href: ACTIVITY_PATH, label: "Back to Activity log" };
}

export function appEntry(setupComplete: boolean, greetingSeen: boolean, lastBot = "") {
  if (!setupComplete) return GREETING_PATH;
  if (!greetingSeen) return GREETING_PATH;
  return botHome(lastBot);
}

export function botHome(lastBot: string) {
  if (!lastBot) return ACTIVITY_PATH;
  const path = greetingExit(`/desk?bot=${lastBot}`);
  return path === ACTIVITY_PATH ? ACTIVITY_PATH : path;
}

export function greetingExit(destination: string) {
  if (destination === ACTIVITY_PATH) return ACTIVITY_PATH;
  const match = /^\/desk\?bot=([a-z]+)$/.exec(destination);
  if (!match || !isBotId(match[1])) return ACTIVITY_PATH;
  const bot = BOTS.find((item) => item.id === match[1]);
  if (!bot || bot.comingSoon) return ACTIVITY_PATH;
  return `/desk?bot=${bot.id}`;
}
