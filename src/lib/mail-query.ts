export const PLATFORM_DOMAINS = {
  naukri: ["naukri.com"],
  linkedin: ["linkedin.com"],
  instahyre: ["instahyre.com"],
  indeed: ["indeed.com"],
} as const;

export const JOB_MAIL_DOMAINS = [
  "naukri.com",
  "linkedin.com",
  "instahyre.com",
  "indeed.com",
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "myworkday.com",
  "myworkdayjobs.com",
  "smartrecruiters.com",
];

export const ATS_DOMAINS = [
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "myworkday.com",
  "myworkdayjobs.com",
  "smartrecruiters.com",
];

const BOARDS = [
  { key: "naukri", label: "Naukri", domains: ["naukri.com"], aliases: ["naukari", "naukarri", "naukrii", "naukery", "naukry", "nauk ri"] },
  { key: "linkedin", label: "LinkedIn", domains: ["linkedin.com"], aliases: ["linkdin", "linkedinn", "linkeden", "linked in", "linkd in"] },
  { key: "instahyre", label: "Instahyre", domains: ["instahyre.com"], aliases: ["instahire", "instahier", "insta hyre", "insta hire"] },
  { key: "indeed", label: "Indeed", domains: ["indeed.com"], aliases: ["indead", "indded", "in deed"] },
] as const;

export type NamedPlatform = { label: string; domains: string[] };

export const WATCH_BOARD_KEYS = ["naukri", "linkedin", "instahyre", "indeed"] as const;
export type WatchBoard = (typeof WATCH_BOARD_KEYS)[number];
export type WatchBoards = Record<WatchBoard, boolean>;

export function defaultWatchBoards(): WatchBoards {
  return { naukri: true, linkedin: true, instahyre: true, indeed: true };
}

export function readWatchBoards(watch?: Partial<WatchBoards> | null): WatchBoards {
  const next = defaultWatchBoards();
  for (const key of WATCH_BOARD_KEYS) {
    const value = watch?.[key];
    if (typeof value === "boolean") next[key] = value;
  }
  return next;
}

export function watchDomains(
  watch?: Partial<WatchBoards> | null,
  customs?: { domain?: string | null; host?: string | null; enabled?: boolean | null }[] | null,
) {
  const flags = readWatchBoards(watch);
  const boards = WATCH_BOARD_KEYS.filter((key) => flags[key]).flatMap((key) => [...PLATFORM_DOMAINS[key]]);
  const extra = (customs ?? [])
    .filter((site) => site.enabled !== false)
    .map((site) => normalizeJobDomain(site.host || site.domain || ""))
    .filter(Boolean);
  return [...new Set([...boards, ...extra, ...ATS_DOMAINS])];
}

export function normalizeJobDomain(value: string) {
  const host = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return "";
  return host;
}

export type StoredCustomSite = {
  name: string;
  domain: string;
  host: string;
  ats?: string;
  enabled: boolean;
};

export function readCustomJobSites(value: unknown): StoredCustomSite[] {
  if (!Array.isArray(value)) return [];
  const sites: StoredCustomSite[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const name = "name" in row && typeof row.name === "string" ? row.name.trim() : "";
    const rawHost =
      "host" in row && typeof row.host === "string" && row.host.trim()
        ? row.host
        : "domain" in row && typeof row.domain === "string"
          ? row.domain
          : "";
    const host = normalizeJobDomain(rawHost);
    if (!name || !host) continue;
    const ats = "ats" in row && typeof row.ats === "string" ? row.ats.trim() : "";
    const enabled = !("enabled" in row) || row.enabled !== false;
    sites.push({ name, domain: host, host, enabled, ...(ats ? { ats } : {}) });
  }
  return sites;
}

export type MailBucket = "applied" | "invite" | "alert" | "task" | "auto_reply";

function levenshtein(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const old = row[j] ?? 0;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(old + 1, (row[j - 1] ?? 0) + 1, previous + cost);
      previous = old;
    }
  }
  return row[b.length] ?? a.length;
}

function closeTo(token: string, key: string) {
  if (token.length < 5 || key.length < 5) return false;
  if (Math.abs(token.length - key.length) > 1) return false;
  return levenshtein(token, key) <= 1;
}

function boardToken(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function platformsInText(text: string): NamedPlatform | undefined {
  const q = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = q.split(" ").filter(Boolean);
  const candidates = [...tokens];
  for (let i = 0; i < tokens.length - 1; i += 1) candidates.push(`${tokens[i]} ${tokens[i + 1]}`, `${tokens[i]}${tokens[i + 1]}`);
  const boards = [];
  const seen = new Set<string>();
  for (const token of candidates) {
    const flat = boardToken(token);
    for (const board of BOARDS) {
      if (seen.has(board.key)) continue;
      const names = [board.key, ...(board.aliases as readonly string[])].map(boardToken);
      if (names.includes(flat) || closeTo(flat, board.key)) {
        seen.add(board.key);
        boards.push(board);
      }
    }
  }
  const only = /\bonly\b/.test(q) && boards.length > 0;
  const wantAts = !only && /\b(ats|greenhouse|lever|workday|ashby|smartrecruiters)\b/.test(q);
  if (!boards.length && !wantAts) return undefined;
  const domains = [
    ...new Set([...boards.flatMap((board) => [...board.domains]), ...(wantAts ? ATS_DOMAINS : [])]),
  ];
  const label = boards.length ? boards.map((board) => board.label).join(" and ") : "Company site";
  return { label, domains };
}

export function domainsInText(text: string) {
  return platformsInText(text)?.domains;
}

export type RoleFocus = {
  topic: string;
  needles: string[];
  related: string[];
  relatedLabel: string;
  strict: boolean;
};

const ROLE_PHRASES: { topic: string; re: RegExp; needles: string[] }[] = [
  { topic: "full-stack", re: /\bfull[\s-]?stack\b|\bfullstack\b/, needles: ["full stack", "fullstack", "full-stack"] },
  { topic: "front-end", re: /\bfront[\s-]?end\b|\bfrontend\b/, needles: ["front end", "frontend", "front-end"] },
  { topic: "back-end", re: /\bback[\s-]?end\b|\bbackend\b/, needles: ["back end", "backend", "back-end"] },
  { topic: "react", re: /\breact(?:js|\.js)?\b/, needles: ["react", "reactjs", "react.js"] },
  { topic: "node", re: /\bnode(?:js|\.js)?\b/, needles: ["node", "nodejs", "node.js"] },
  { topic: "mern", re: /\bmern\b/, needles: ["mern"] },
  { topic: "angular", re: /\bangular\b/, needles: ["angular"] },
  { topic: "python", re: /\bpython\b/, needles: ["python"] },
  { topic: "java", re: /\bjava(?!script)\b/, needles: ["java"] },
  { topic: "devops", re: /\bdevops\b/, needles: ["devops"] },
];

const FULL_STACK_RELATED = ["node", "nodejs", "node.js", "react", "reactjs", "react.js", "mern"];

export function roleFocus(text: string): RoleFocus | undefined {
  const q = text.toLowerCase();
  const hits = ROLE_PHRASES.filter((phrase) => phrase.re.test(q));
  if (!hits.length) return undefined;
  const topics = new Set(hits.map((hit) => hit.topic));
  const needles = [...new Set(hits.flatMap((hit) => hit.needles))];
  const strict = /\bonly\b/.test(q);
  const related =
    !strict && topics.has("full-stack") && !topics.has("react") && !topics.has("node")
      ? FULL_STACK_RELATED.filter((needle) => !needles.includes(needle))
      : [];
  return {
    topic: hits.map((hit) => hit.topic).join(" and "),
    needles,
    related,
    relatedLabel: "Node/React",
    strict,
  };
}

function plain(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

export function matchesNeedles(text: string, needles: string[]) {
  if (!text || !needles.length) return false;
  const spaced = ` ${plain(text)} `;
  const tight = spaced.replace(/ /g, "");
  return needles.some((needle) => {
    const token = plain(needle);
    if (!token) return false;
    return spaced.includes(` ${token} `) || tight.includes(token.replace(/ /g, ""));
  });
}

export function matchesRole(text: string, focus: RoleFocus) {
  return matchesNeedles(text, focus.needles);
}

export function isBulkApplyDigest(subject: string) {
  return /\byou applied for \d+ jobs?\b/i.test(subject);
}

function listsMatchingRole(snippet: string, needles: string[]) {
  const text = snippet.replace(/\byou applied for \d+ jobs?\b/gi, " ");
  return matchesNeedles(text, needles) && /\b(engineer|developer|designer|architect|sde|intern)\b/i.test(text);
}

export function mailRelevance(
  input: { subject: string; snippet?: string; from: string },
  focus?: RoleFocus,
): "exact" | "related" | "skip" {
  if (isJobNoise(input)) return "skip";
  if (!focus) return "exact";
  const snippet = input.snippet ?? "";
  if (isBulkApplyDigest(input.subject)) {
    return listsMatchingRole(snippet, focus.needles) ? "exact" : "skip";
  }
  if (matchesNeedles(input.subject, focus.needles)) return "exact";
  if (matchesNeedles(input.subject, focus.related)) return "related";
  if (matchesNeedles(snippet, focus.needles)) return "exact";
  if (matchesNeedles(snippet, focus.related)) return "related";
  return "skip";
}

const CLEAR_JOB = /\b(interview|invitation|invited to apply|you applied|your application|application viewed|shortlisted|job alert|jobs? for|new jobs|hiring|opening for|apply now)\b/i;
const NOISE_TEXT = /recently posted|popular in your network|people you may know|invited you to connect|\bnew message\b|is trending|\bnewsletter\b|\bdigest\b|roadmap|should know|\btricks\b|need advice|hi everybody|community thread|glassdoor.{0,24}(discuss|community|chat)|(discuss|community|chat).{0,24}glassdoor/i;
const NOISE_HOST = /medium\.com|substack\.com|stackademic\.com|\bmedium\b|\bstackademic\b|\bsubstack\b/i;

export function isJobNoise(input: { subject: string; snippet?: string; from: string }) {
  const hay = `${input.subject}\n${input.snippet ?? ""}\n${input.from}`;
  if (!NOISE_TEXT.test(hay) && !NOISE_HOST.test(hay)) return false;
  return !CLEAR_JOB.test(input.subject);
}

export function keepsJobMail(input: { subject: string; snippet?: string; from: string }, focus?: RoleFocus) {
  return mailRelevance(input, focus) !== "skip";
}

export type CompanyAsk = { name: string; domain?: string };

const KNOWN_COMPANY_DOMAINS: Record<string, string> = {
  ust: "ust.com",
  vercel: "vercel.com",
};

const COMPANY_STOP = new Set(["me", "you", "them", "us", "the", "a", "my", "your", "this", "that"]);

export function companiesInText(text: string): CompanyAsk[] | undefined {
  const match = text.match(/\b(?:any\s+)?(?:e?mails?|messages?)\s+from\s+(.+)$/i);
  if (!match?.[1]) return undefined;
  const tail = match[1]
    .replace(/[?.!]+$/g, "")
    .replace(/\b(this month|this week|today|yesterday|last month|last \d+ days?|the last \d+ days?|in bullet points|short)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const parts = tail
    .split(/\s*(?:\/|,|\band\b)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 1 && !COMPANY_STOP.has(part.toLowerCase()) && !platformsInText(part));
  if (!parts.length) return undefined;
  return parts.map((name) => {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const domain = KNOWN_COMPANY_DOMAINS[key];
    return domain ? { name, domain } : { name };
  });
}

export function companyMailQuery(filter: { after: Date; before?: Date; companies: CompanyAsk[] }) {
  const after = Math.floor(filter.after.getTime() / 1000);
  const before = filter.before ? ` before:${Math.floor(filter.before.getTime() / 1000)}` : "";
  const parts = filter.companies.flatMap((company) => {
    const quoted = company.name.includes(" ") ? `"${company.name.replace(/"/g, "")}"` : company.name;
    return company.domain ? [`from:${company.domain}`, quoted] : [quoted];
  });
  return `after:${after}${before} (${parts.join(" OR ")})`;
}

const COMPANY_JOB = /\b(interview|invitation|invited|you applied|your application|application|shortlisted|job alert|jobs? for|new jobs|hiring|opening|apply now|recruiter|offer|candidate|opportunity)\b/i;
const COMPANY_PRODUCT = /\b(sign[\s-]?in|log[\s-]?in|verify your|password|security alert|deployment|preview|invoice|receipt|billing|newsletter|product update|welcome to|magic link|one[- ]time code|\botp\b|build failed|build succeeded)\b/i;

export function companyMailKind(input: { subject: string; snippet?: string }): "job" | "product" {
  const hay = `${input.subject} ${input.snippet ?? ""}`;
  const job = COMPANY_JOB.test(hay);
  const product = COMPANY_PRODUCT.test(hay);
  if (job && !product) return "job";
  if (product && !job) return "product";
  if (job) return "job";
  return product ? "product" : "job";
}

export function matchesCompany(input: { subject: string; snippet?: string; from: string }, companies: CompanyAsk[]) {
  const email = (input.from.match(/<([^>]+)>/)?.[1] ?? input.from).trim().toLowerCase();
  const host = email.includes("@") ? email.slice(email.lastIndexOf("@") + 1) : "";
  const hay = `${input.from} ${input.subject} ${input.snippet ?? ""}`.toLowerCase();
  return companies.some((company) => {
    if (company.domain && (host === company.domain || host.endsWith(`.${company.domain}`))) return true;
    return hay.includes(company.name.toLowerCase());
  });
}

export function platformLabel(from: string) {
  const email = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  const host = email.includes("@") ? email.slice(email.lastIndexOf("@") + 1) : "";
  if (host === "naukri.com" || host.endsWith(".naukri.com")) return "Naukri";
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return "LinkedIn";
  if (host === "instahyre.com" || host.endsWith(".instahyre.com")) return "Instahyre";
  if (host === "indeed.com" || host.endsWith(".indeed.com")) return "Indeed";
  return "";
}

export function jobMailQuery(filter: {
  after: Date;
  before?: Date;
  domains?: string[];
  locked?: boolean;
  terms?: string[];
  quiet?: boolean;
}) {
  if (filter.locked && !filter.domains?.length) {
    throw new Error("Platform filter required");
  }
  const narrowed = Boolean(filter.domains?.length);
  const domains = narrowed ? filter.domains! : JOB_MAIL_DOMAINS;
  const after = Math.floor(filter.after.getTime() / 1000);
  const before = filter.before ? ` before:${Math.floor(filter.before.getTime() / 1000)}` : "";
  const from = domains.map((domain) => `from:${domain}`).join(" OR ");
  const loose = narrowed || filter.terms?.length ? "" : " OR interview OR application OR recruiter OR shortlisted OR assessment OR hiring";
  const terms = filter.terms?.length
    ? ` (${filter.terms.map((term) => (term.includes(" ") ? `"${term}"` : term)).join(" OR ")})`
    : "";
  const quiet = filter.quiet
    ? ' -from:medium.com -from:substack.com -subject:"recently posted" -subject:"popular in your network"'
    : "";
  return `after:${after}${before} (${from}${loose})${terms}${quiet}`;
}

export function fromMatchesDomains(from: string, domains: string[]) {
  const email = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  const host = email.includes("@") ? email.slice(email.lastIndexOf("@") + 1) : "";
  if (!host) return false;
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

const CLEAR_APPLIED =
  /\b(thanks for applying|thank you for applying|application received|(?:we |we've |i )?received your application|you applied|application viewed|application submitted|your application (?:was |has been )?(?:received|viewed|submitted|successful))\b/i;
const TASK_MAIL = /\b(take[- ]home|task assignment|coding test)\b/i;

export function isAutoReply(input: { subject: string; autoSubmitted?: string }) {
  const header = (input.autoSubmitted ?? "").trim().toLowerCase();
  if (header && header !== "no") return true;
  return /^(automatic reply\b|auto\s*:)/i.test(input.subject.trim());
}

export function senderLabel(from: string) {
  const trimmed = from.replace(/\s+/g, " ").trim();
  const named = trimmed.match(/^(.*?)\s*<([^>]+)>\s*$/);
  if (!named) return trimmed;
  const name = named[1].replace(/^"|"$/g, "").trim();
  const email = named[2].trim();
  if (name && !name.includes("@")) return name;
  return email || trimmed;
}

export function mailBucket(subject: string, snippet = "", autoSubmitted = ""): MailBucket {
  if (isAutoReply({ subject, autoSubmitted })) return "auto_reply";
  const text = `${subject} ${snippet}`;
  if (CLEAR_APPLIED.test(text)) return "applied";
  if (TASK_MAIL.test(text)) return "task";
  if (/\b(interview|invitation|invited|shortlist|assessment|coding round)\b/i.test(text)) return "invite";
  return "alert";
}

export function clipAtWord(text: string, max = 64) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const space = slice.lastIndexOf(" ");
  const base = (space >= 24 ? slice.slice(0, space) : slice).trimEnd();
  return `${base}…`;
}

function readable(value: string) {
  return value
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[\uFE0E\uFE0F\u200D]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tidy(value: string) {
  return readable(value)
    .replace(/\b(has been|was|were|viewed|submitted|successfully|your application|on naukri).*/i, "")
    .replace(/^[\s:'"|\-–]+|[\s:'"|\-–.,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function plainWords(value: string) {
  return value.replace(/[^\p{L}\p{N}\s.+/#&'-]/gu, " ").replace(/\s+/g, " ").trim();
}

function isGenericRole(value: string) {
  return /^(jobs?|alerts?|openings?|vacancies|positions?|roles?|opportunit(?:y|ies)|recommended(?: jobs?)?|new jobs?|naukri|linkedin|indeed|instahyre)$/i.test(plainWords(value));
}

function polishRole(role: string) {
  return role.replace(/\bnode\s*js\b/i, "Node.js").replace(/\breact\s*js\b/i, "React").replace(/\s+/g, " ").trim();
}

function looksLikeTitle(value: string) {
  return /\b(engineer|developer|designer|analyst|manager|lead|architect|intern|consultant|specialist|scientist|administrator|sde|full[\s-]?stack|frontend|backend|back[\s-]?end|front[\s-]?end)\b/i.test(value);
}

function looksLikePlace(value: string) {
  return /^(remote|chennai|bangalore|bengaluru|hyderabad|mumbai|pune|delhi|noida|gurgaon|gurugram|kolkata|ahmedabad|jaipur|kochi|india|work from home)$/i.test(value.trim());
}

function splitPlace(title: string) {
  const match = title.match(/^(.+?)\s+in\s+([A-Za-z][\w .'-]{1,28})$/);
  if (!match?.[1] || !match[2]) return { role: title, place: null as string | null };
  return { role: match[1].trim(), place: match[2].trim() };
}

function asTitle(role: string, company: string | null, place: string | null) {
  const cleanRole = role.trim();
  if (cleanRole.length < 2 || isGenericRole(cleanRole)) return null;
  return {
    role: clipAtWord(cleanRole, 72),
    company: company && !isGenericRole(company) ? clipAtWord(company, 40) : null,
    place,
  };
}

export function roleAtCompany(subject: string) {
  const stripped = readable(
    subject
      .replace(/^(re|fw|fwd):\s*/i, "")
      .replace(/^(application viewed|your application|job alert|naukri alert|interview invitation|interview scheduled|recommended job|new job)\s*[:|\-–]\s*/i, ""),
  );
  const hired = stripped.match(/\bfor\s+(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (hired?.[1] && hired[2]) {
    const placed = splitPlace(tidy(hired[1]));
    const company = tidy(hired[2]);
    const hit = asTitle(placed.role, looksLikeTitle(company) ? null : company, placed.place);
    if (hit && looksLikeTitle(hit.role)) return hit;
  }
  const at = stripped.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (at?.[1] && at[2]) {
    const role = tidy(at[1]);
    const rest = tidy(at[2]);
    if (isGenericRole(role) && looksLikeTitle(rest)) {
      const placed = splitPlace(rest);
      const hit = asTitle(placed.role, null, placed.place);
      if (hit) return hit;
    }
    if (!isGenericRole(role)) {
      const placed = splitPlace(role);
      const hit = asTitle(placed.role, looksLikeTitle(rest) ? null : rest, placed.place);
      if (hit) return hit;
    }
  }
  const listed = stripped.match(/^new\s+(.+?)\s+jobs?\s+in\s+(.+?)(?:\s+matching\b|\s+[-–]\s+|$)/i);
  if (listed?.[1] && listed[2]) {
    const role = polishRole(listed[1]);
    const hit = asTitle(looksLikeTitle(role) ? role : `${role} jobs`, null, listed[2].trim());
    if (hit) return hit;
  }
  const parts = stripped
    .split("|")
    .map((part) => tidy(part))
    .filter((part) => part && !isGenericRole(part) && !/job loc/i.test(part));
  const best = parts.find((part) => looksLikeTitle(part)) ?? parts[0];
  if (best) {
    const placed = splitPlace(best);
    const second = parts[parts.indexOf(best) + 1] ?? "";
    const place = placed.place ?? (second && looksLikePlace(second) ? second : null);
    const company = second && !place && !looksLikeTitle(second) ? second : null;
    const hit = asTitle(polishRole(placed.role), company, place);
    if (hit && (looksLikeTitle(hit.role) || hit.role.split(" ").length <= 6)) return hit;
  }
  const placed = splitPlace(stripped);
  if (looksLikeTitle(placed.role)) return asTitle(placed.role, null, placed.place);
  return null;
}

export function jobLine(hit: { role: string; company?: string | null; place?: string | null }) {
  if (hit.company) return `${hit.role} at ${hit.company}`;
  if (hit.place) return `${hit.role}, ${hit.place}`;
  return hit.role;
}

export function cleanSubject(subject: string) {
  const text = readable(
    subject
      .replace(/^(re|fw|fwd):\s*/i, "")
      .replace(/^(job alert|recommended job|new job|jobs?)\s*[:|\-–]\s*/i, ""),
  );
  const parts = text
    .split("|")
    .map((part) => tidy(part))
    .filter((part) => part && !isGenericRole(part));
  const first = parts.find((part) => looksLikeTitle(part)) ?? parts[0];
  return first ? clipAtWord(first, 90) : "";
}

function rangePhrase(label: string) {
  const clean = label.trim() || "that range";
  if (/^(this month|this week|today|yesterday|last month)$/.test(clean)) return clean;
  if (clean.startsWith("in ")) return clean;
  return `in ${clean}`;
}

function tallyPhrase(applied: number, invites: number, alerts: number) {
  const parts = [
    applied ? `${applied} applied` : "",
    invites ? `${invites} ${invites === 1 ? "invite" : "invites"}` : "",
    alerts ? `${alerts} ${alerts === 1 ? "alert" : "alerts"}` : "",
  ].filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

export function mailSearchSummary(input: {
  count: number;
  label: string;
  platform?: string;
  topic?: string;
  applied?: number;
  invites?: number;
  alerts?: number;
  related?: number;
  relatedLabel?: string;
  lines?: string[];
  approximate?: boolean;
  opened?: number;
}) {
  const label = rangePhrase(input.label);
  const who = input.topic ? `${input.topic} mail` : input.platform ? `${input.platform} mail` : "job mail";
  const relatedCount = input.related ?? 0;
  const relatedLabel = input.relatedLabel || "Node/React";
  if (input.count <= 0) {
    if (input.topic && relatedCount > 0) return `No ${who} ${label}. Show related ${relatedLabel} alerts?`;
    return input.topic ? `No ${who} ${label}. Show all job mail ${label}?` : `No ${who} ${label}.`;
  }
  const applied = input.applied ?? 0;
  const invites = input.invites ?? 0;
  const alerts = input.alerts ?? 0;
  if (input.topic) {
    const name = input.platform ? `${input.platform} ${input.topic}` : input.topic;
    const noun =
      alerts === input.count && applied === 0 && invites === 0
        ? input.count === 1
          ? "alert"
          : "alerts"
        : input.count === 1
          ? "email"
          : "emails";
    const related = relatedCount > 0 ? ` (+ ${relatedCount} related ${relatedLabel})` : "";
    return `${input.count} ${name} ${noun} ${label} — ${applied} applied, ${invites} invites, ${alerts} alerts${related}.`;
  }
  const noun = input.count === 1 ? "email" : "emails";
  const name = input.platform ? `${input.platform} ` : "job ";
  const tally = tallyPhrase(applied, invites, alerts);
  const about = input.approximate ? "About " : "";
  return tally ? `${about}${input.count} ${name}${noun} ${label}. ${tally}.` : `${about}${input.count} ${name}${noun} ${label}.`;
}
