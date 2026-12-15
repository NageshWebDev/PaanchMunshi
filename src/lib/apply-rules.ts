import type { ProfileData } from "@/lib/schemas";

export const APPLY_BATCH_DEFAULT = 10;
export const APPLY_MAX_RETRIES = 2;
export const APPLY_LEASE_MS = 3 * 60 * 1000;

export type JobSnapshot = {
  company: string;
  role: string;
  location: string;
  remote: boolean;
  ctcText: string;
  description: string;
  external: boolean;
  alreadyApplied: boolean;
  loginWall: boolean;
  captcha: boolean;
  otp: boolean;
  siteError: boolean;
  confirmed: boolean;
};

export type ApplyRules = {
  skills: string[];
  locations: string[];
  workMode: ProfileData["screening"]["workMode"];
  minCtcLakh: number | null;
  minMatch: number;
  excludedCompanies: string[];
  excludedStacks: string[];
};

export type ScreenProfile = ProfileData["screening"] & {
  skills: string[];
  links: { linkedin: string; portfolio: string; github: string };
  location: string;
};

const CITY_ALIASES: Record<string, string[]> = {
  bengaluru: ["bangalore"],
  bangalore: ["bengaluru"],
  gurugram: ["gurgaon"],
  gurgaon: ["gurugram"],
  mumbai: ["bombay"],
  bombay: ["mumbai"],
};

const DEMOGRAPHIC = /gender|religion|caste|marital|disability|race|ethnicity|\bage\b|date of birth|dob/i;

export function naukriUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return null;
    if (!/(^|\.)naukri\.com$/i.test(url.hostname)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function parseLakh(value: string) {
  const match = value.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  if (/crore/i.test(value)) return amount * 100;
  return amount;
}

export function rulesFromProfile(profile: ProfileData): ApplyRules {
  return {
    skills: profile.skills.map((skill) => skill.trim()).filter(Boolean),
    locations: profile.screening.locations.map((item) => item.trim()).filter(Boolean),
    workMode: profile.screening.workMode,
    minCtcLakh: parseLakh(profile.screening.expectedCtc),
    minMatch: profile.screening.minMatch,
    excludedCompanies: profile.screening.excludedCompanies.map((item) => item.trim()).filter(Boolean),
    excludedStacks: profile.screening.excludedStacks.map((item) => item.trim()).filter(Boolean),
  };
}

function includesTerm(haystack: string, needle: string) {
  const text = haystack.toLowerCase();
  const term = needle.trim().toLowerCase();
  if (!term) return false;
  if (text.includes(term)) return true;
  return (CITY_ALIASES[term] ?? []).some((alias) => text.includes(alias));
}

export function resumeMatch(skills: string[], snapshot: Pick<JobSnapshot, "role" | "description">) {
  const usable = skills.map((skill) => skill.trim()).filter(Boolean);
  if (usable.length === 0) return 100;
  const blob = `${snapshot.role}\n${snapshot.description}`.toLowerCase();
  const hit = usable.filter((skill) => blob.includes(skill.toLowerCase())).length;
  return Math.round((hit / usable.length) * 100);
}

export function filterJob(rules: ApplyRules, snapshot: JobSnapshot): { ok: true } | { ok: false; reason: string } {
  if (snapshot.external) return { ok: false, reason: "external apply" };
  const company = snapshot.company.toLowerCase();
  if (rules.excludedCompanies.some((item) => company.includes(item.toLowerCase()))) {
    return { ok: false, reason: "excluded company" };
  }
  const blob = `${snapshot.role}\n${snapshot.description}`.toLowerCase();
  if (rules.excludedStacks.some((item) => blob.includes(item.toLowerCase()))) {
    return { ok: false, reason: "excluded stack" };
  }
  const jobCtc = parseLakh(snapshot.ctcText);
  if (rules.minCtcLakh !== null && jobCtc !== null && jobCtc < rules.minCtcLakh) {
    return { ok: false, reason: "below minimum CTC" };
  }
  if (rules.minMatch > 0 && resumeMatch(rules.skills, snapshot) < rules.minMatch) {
    return { ok: false, reason: "resume match" };
  }
  const allowsRemote = snapshot.remote && (rules.workMode === "remote" || rules.workMode === "any" || rules.workMode === "hybrid");
  if (!allowsRemote && rules.locations.length > 0) {
    const place = snapshot.location || snapshot.description;
    const allowed = rules.locations.some((location) => includesTerm(place, location));
    if (!allowed) return { ok: false, reason: "location" };
  }
  return { ok: true };
}

export function screenProfile(profile: ProfileData): ScreenProfile {
  return {
    ...profile.screening,
    skills: profile.skills,
    links: {
      linkedin: profile.personal.linkedin,
      portfolio: profile.personal.portfolio,
      github: profile.personal.github,
    },
    location: profile.personal.location,
  };
}

export function answerForQuestion(
  question: string,
  options: string[],
  profile: ScreenProfile,
): { answer: string } | { unknown: true } | { demographic: true } {
  const text = question.trim();
  if (!text) return { unknown: true };
  if (DEMOGRAPHIC.test(text)) return { demographic: true };
  const saved = profile.otherAnswers.find((item) => {
    const prior = item.question.trim().toLowerCase();
    const asked = text.toLowerCase();
    return prior && (asked.includes(prior) || prior.includes(asked.slice(0, 80)));
  });
  const skillYear = profile.skillYears.find((item) => item.skill && text.toLowerCase().includes(item.skill.toLowerCase()) && /year|experience/i.test(text));
  const direct =
    saved?.answer ||
    (skillYear ? skillYear.years : "") ||
    (/expected ctc|expected salary/i.test(text) ? profile.expectedCtc : "") ||
    (/current ctc|current salary|present ctc/i.test(text) ? profile.currentCtc : "") ||
    (/notice/i.test(text) ? profile.noticePeriod : "") ||
    (/total experience|years of experience|overall experience/i.test(text) ? profile.yearsOfExperience : "") ||
    (/current company|current employer/i.test(text) ? profile.currentCompany : "") ||
    (/current (title|designation|role)/i.test(text) ? profile.currentTitle : "") ||
    (/location|city/i.test(text) ? profile.locations.join(", ") || profile.location : "") ||
    (/linkedin/i.test(text) ? profile.links.linkedin : "") ||
    (/github/i.test(text) ? profile.links.github : "") ||
    (/portfolio|website/i.test(text) ? profile.links.portfolio : "");
  const answer = direct.trim();
  if (!answer) return { unknown: true };
  if (options.length > 0 && !options.some((option) => option.trim().toLowerCase() === answer.toLowerCase())) {
    return { unknown: true };
  }
  return { answer };
}

export function shouldRequeue(state: string, leaseUntil: Date | null | undefined, now: Date) {
  if (state !== "filtering" && state !== "applying") return false;
  if (!leaseUntil) return true;
  return leaseUntil.getTime() <= now.getTime();
}

export function afterSiteError(retries: number) {
  if (retries >= APPLY_MAX_RETRIES) return { state: "blocked" as const, reason: "site error", retries };
  return { state: "queued" as const, reason: "", retries: retries + 1 };
}
