import {
  ATS_DOMAINS,
  PLATFORM_DOMAINS,
  WATCH_BOARD_KEYS,
  platformLabel,
  readCustomJobSites,
  readWatchBoards,
  type StoredCustomSite,
  type WatchBoard,
  type WatchBoards,
} from "@/lib/mail-query";

export const BOARD_LABELS: Record<WatchBoard, string> = {
  naukri: "Naukri",
  linkedin: "LinkedIn",
  instahyre: "Instahyre",
  indeed: "Indeed",
};

export const ATS_LABELS = ["Greenhouse", "Lever", "Ashby", "Workday", "SmartRecruiters"] as const;

const ATS_HOSTS: { label: (typeof ATS_LABELS)[number]; suffixes: string[] }[] = [
  { label: "Greenhouse", suffixes: ["greenhouse.io"] },
  { label: "Lever", suffixes: ["lever.co"] },
  { label: "Ashby", suffixes: ["ashbyhq.com"] },
  { label: "Workday", suffixes: ["myworkday.com", "myworkdayjobs.com"] },
  { label: "SmartRecruiters", suffixes: ["smartrecruiters.com"] },
];

const NAME_SKIP = new Set([
  "www",
  "careers",
  "career",
  "jobs",
  "job",
  "apply",
  "boards",
  "job-boards",
  "hire",
  "hiring",
  "talent",
  "recruiting",
  "work",
  "greenhouse",
  "lever",
  "ashbyhq",
  "myworkday",
  "myworkdayjobs",
  "smartrecruiters",
]);

const MULTI_SUFFIX = new Set(["co", "com", "org", "net", "ac", "gov"]);

export type ParsedCareerLink = {
  host: string;
  name: string;
  ats?: string;
  origin: string;
};

export function companySitesLabel(count: number) {
  return count === 1 ? "1 company site" : `${count} company sites`;
}

export function jobSitesMenuLabel(boardsOn: number, companySites = 0) {
  const boards = boardsOn === 1 ? "1 board on" : `${boardsOn} boards on`;
  if (companySites <= 0) return boards;
  return `${boards} · ${companySitesLabel(companySites)}`;
}

export function detectAts(host: string) {
  const name = host.toLowerCase();
  return ATS_HOSTS.find((row) => row.suffixes.some((suffix) => name === suffix || name.endsWith(`.${suffix}`)))?.label;
}

export function boardMatchPatterns(key: WatchBoard) {
  const domain = PLATFORM_DOMAINS[key][0];
  return [`https://${domain}/*`, `https://*.${domain}/*`];
}

export function atsMatchPatterns() {
  return ATS_DOMAINS.flatMap((domain) => [`https://${domain}/*`, `https://*.${domain}/*`]);
}

export function siteMatchPattern(host: string) {
  return `https://${host}/*`;
}

export function enabledMatchPatterns(
  watch?: Partial<WatchBoards> | null,
  customs?: { host?: string | null; enabled?: boolean | null }[] | null,
) {
  const flags = readWatchBoards(watch);
  const boards = WATCH_BOARD_KEYS.filter((key) => flags[key]).flatMap((key) => boardMatchPatterns(key));
  const extra = (customs ?? [])
    .filter((site) => site.enabled !== false && site.host)
    .map((site) => siteMatchPattern(site.host!));
  return [...new Set([...boards, ...extra, ...atsMatchPatterns()])];
}

export function parseCareerLink(value: string): ParsedCareerLink | null {
  const raw = value.trim();
  if (!raw || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
  if (host.split(".").some((label) => !label || label.length > 63)) return null;
  const ats = detectAts(host);
  return { host, name: companyName(host, url.pathname, Boolean(ats)), ats, origin: siteMatchPattern(host) };
}

function companyName(host: string, pathname: string, ats: boolean) {
  if (ats) {
    const slug = pathname
      .split("/")
      .map((part) => {
        try {
          return decodeURIComponent(part).trim();
        } catch {
          return part.trim();
        }
      })
      .find((part) => part && !/^(jobs?|careers?|apply)$/i.test(part) && !/^[a-z]{2}(-[a-z]{2})?$/i.test(part));
    if (slug) return titleCase(slug);
  }
  const labels = host.split(".");
  let core = labels.slice(0, -1);
  if (core.length >= 2 && MULTI_SUFFIX.has(core[core.length - 1] ?? "")) core = core.slice(0, -1);
  const meaningful = core.filter((label) => !NAME_SKIP.has(label) && !/^wd\d+$/.test(label));
  const label = meaningful[0] || core[core.length - 1] || labels[0] || host;
  return titleCase(label);
}

function titleCase(value: string) {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function presentCustomSites(value: unknown): StoredCustomSite[] {
  return readCustomJobSites(value).map((site) => {
    if (site.ats) return site;
    const ats = detectAts(site.host);
    return ats ? { ...site, ats } : site;
  });
}

const LABEL_KEY: Record<string, WatchBoard> = {
  Naukri: "naukri",
  LinkedIn: "linkedin",
  Instahyre: "instahyre",
  Indeed: "indeed",
};

export function nextBoardMailAt(
  current: Partial<Record<WatchBoard, Date | string | null>> | null | undefined,
  rows: { from: string; date: string | Date }[],
) {
  const next: Partial<Record<WatchBoard, Date>> = {};
  for (const key of WATCH_BOARD_KEYS) {
    const value = current?.[key];
    if (!value) continue;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) next[key] = date;
  }
  let changed = false;
  for (const row of rows) {
    const key = LABEL_KEY[platformLabel(row.from)];
    if (!key) continue;
    const date = new Date(row.date);
    if (Number.isNaN(date.getTime())) continue;
    const previous = next[key];
    if (!previous || date > previous) {
      next[key] = date;
      changed = true;
    }
  }
  return changed ? next : null;
}

export function boardsFromRows(rows: { key: WatchBoard; enabled: boolean }[]) {
  const next = readWatchBoards(null);
  const seen = new Set<WatchBoard>();
  for (const row of rows) {
    if (!WATCH_BOARD_KEYS.includes(row.key) || seen.has(row.key)) continue;
    seen.add(row.key);
    next[row.key] = row.enabled;
  }
  return next;
}
