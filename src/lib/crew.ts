import { BOTS, deskChatHref, type BotId } from "@/lib/bots";

export const CREW_IDS = ["daakiya", "darzi", "harkara", "munim", "ustaad"] as const;

export type CrewId = (typeof CREW_IDS)[number];

export type CrewHandoff = {
  kind: "handoff";
  bot: CrewId;
  blurb: string;
  cta?: { label: string; href: string; disabled?: boolean };
};

const CREW: { id: CrewId; botId: BotId; aliases: string[] }[] = [
  { id: "daakiya", botId: "mail", aliases: ["daakiya", "mail"] },
  { id: "darzi", botId: "resume", aliases: ["darzi", "resume"] },
  { id: "harkara", botId: "apply", aliases: ["harkara", "apply"] },
  { id: "munim", botId: "tracker", aliases: ["munim", "tracker"] },
  { id: "ustaad", botId: "interview", aliases: ["ustaad", "interview"] },
];

function botFor(id: CrewId) {
  const crew = CREW.find((item) => item.id === id)!;
  const bot = BOTS.find((item) => item.id === crew.botId)!;
  return { crew, bot };
}

export function crewById(id: CrewId) {
  return botFor(id);
}

export function crewBlurb(id: CrewId) {
  return botFor(id).bot.blurbs[0] ?? "";
}

function pick(lines: string[], seed: string) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash + seed.charCodeAt(index)) % 997;
  return lines[hash % lines.length] ?? lines[0] ?? "";
}

export function handoffFor(id: CrewId, text = ""): CrewHandoff {
  const { crew, bot } = botFor(id);
  const blurb = pick(bot.blurbs, text || id);
  if (bot.comingSoon) {
    return { kind: "handoff", bot: crew.id, blurb, cta: { label: "Coming soon", href: deskChatHref(bot.id), disabled: true } };
  }
  return { kind: "handoff", bot: crew.id, blurb, cta: { label: `Open ${bot.name}`, href: deskChatHref(bot.id) } };
}

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function aliasCrew(word: string) {
  return CREW.find((crew) => crew.aliases.includes(word));
}

function framedCrew(q: string) {
  const frames = [
    /\bwhat does (?:the )?([a-z]+)(?: bot| munshi)? do\b/,
    /\bwho is (?:the )?([a-z]+)(?: bot| munshi)?\b/,
    /\bopen (?:the )?([a-z]+)(?: bot| munshi)?\b/,
    /\btell me about (?:the )?([a-z]+)(?: bot| munshi)?\b/,
  ];
  for (const frame of frames) {
    const word = q.match(frame)?.[1];
    if (word && word !== "yourself" && word !== "you") {
      const crew = aliasCrew(word);
      if (crew) return crew;
    }
  }
  return undefined;
}

function namedCrew(q: string) {
  const hits = CREW.flatMap((crew) => {
    const at = q.search(new RegExp(`\\b${crew.id}\\b`));
    return at >= 0 ? [{ crew, at }] : [];
  }).sort((a, b) => a.at - b.at);
  return hits[0]?.crew ?? framedCrew(q);
}

function jobOther(current: BotId, q: string): CrewId | undefined {
  const mailScan = /\b(check|scan|inbox|unread|gmail|emails?|mails?)\b/.test(q);
  const rules: { id: CrewId; re: RegExp; skipOnMailScan?: boolean }[] = [
    { id: "darzi", re: /\b(tailor|tailoring)\b/ },
    { id: "darzi", re: /\b(resume|cv)\b/, skipOnMailScan: true },
    { id: "harkara", re: /\b(apply|applying|submit)\b/ },
    { id: "munim", re: /\b(tracker|ledger|follow-?ups?)\b/, skipOnMailScan: true },
    { id: "ustaad", re: /\b(interview prep|mock interview)\b/ },
    { id: "daakiya", re: /\b(job mail|draft a reply)\b|\b(check|read|scan)\b.{0,24}\b(mail|email|gmail|inbox)\b/ },
  ];
  for (const rule of rules) {
    if (botFor(rule.id).bot.id === current) continue;
    if (rule.skipOnMailScan && mailScan) continue;
    if (rule.re.test(q)) return rule.id;
  }
  return undefined;
}

export function crewHandoff(current: BotId, text: string): CrewHandoff | null {
  const q = normalize(text);
  const named = namedCrew(q);
  if (named && named.botId !== current) return handoffFor(named.id, text);
  const job = jobOther(current, q);
  return job ? handoffFor(job, text) : null;
}

export function isSelfIntro(text: string) {
  const q = normalize(text);
  return /\b(tell me about yourself|introduce yourself|who are you|about you|what (do|does) you do|what you do|what can you do|what is your role|what's your role)\b/.test(q);
}

export function crewIntro(current: BotId, text: string) {
  const q = normalize(text);
  const named = namedCrew(q);
  const aboutSelf = isSelfIntro(q) || (named?.botId === current && framedCrew(q)?.botId === current);
  if (!aboutSelf || crewHandoff(current, text)) return null;
  const bot = BOTS.find((item) => item.id === current);
  if (!bot?.intros.length) return null;
  return pick(bot.intros, text);
}
