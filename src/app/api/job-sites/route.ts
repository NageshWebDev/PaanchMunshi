import { handle, json } from "@/lib/api";
import {
  BOARD_LABELS,
  boardsFromRows,
  enabledMatchPatterns,
  parseCareerLink,
  presentCustomSites,
} from "@/lib/job-sites";
import { WATCH_BOARD_KEYS, readWatchBoards, type WatchBoard } from "@/lib/mail-query";
import { jobSitesSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

function lastMailAt(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function payload(user: {
  watchBoards?: Partial<Record<WatchBoard, boolean>> | null;
  customJobSites?: unknown;
  boardMailAt?: Partial<Record<WatchBoard, Date | null>> | null;
  jobSitesConfirmed?: boolean | null;
}) {
  const stored = readWatchBoards(user.watchBoards);
  const confirmed = Boolean(user.jobSitesConfirmed);
  // Until the user confirms, show boards off so they must turn them on.
  const boards = confirmed ? stored : Object.fromEntries(WATCH_BOARD_KEYS.map((key) => [key, false])) as typeof stored;
  const customSites = presentCustomSites(user.customJobSites);
  return {
    boards: WATCH_BOARD_KEYS.map((key) => ({
      key,
      label: BOARD_LABELS[key],
      enabled: boards[key],
      lastMailAt: lastMailAt(user.boardMailAt?.[key]),
    })),
    customSites: customSites.map((site) => ({
      host: site.host,
      name: site.name,
      enabled: site.enabled,
      ...(site.ats ? { ats: site.ats } : {}),
    })),
    confirmed,
    matches: enabledMatchPatterns(boards, customSites),
  };
}

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    return json(payload(user));
  });
}

export async function PUT(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = jobSitesSchema.parse(await request.json());
    const customs: { name: string; domain: string; host: string; ats: string; enabled: boolean }[] = [];
    const seen = new Set<string>();
    for (const site of body.customSites) {
      const parsed = parseCareerLink(site.host);
      if (!parsed) return json({ error: `${site.host} is not a domain.` }, 400);
      if (seen.has(parsed.host)) return json({ error: `${parsed.host} is already on the list.` }, 400);
      seen.add(parsed.host);
      customs.push({
        name: site.name.trim() || parsed.name,
        domain: parsed.host,
        host: parsed.host,
        ats: parsed.ats ?? "",
        enabled: site.enabled,
      });
    }
    const nextBoards = boardsFromRows(body.boards);
    user.watchBoards = nextBoards;
    user.customJobSites = customs;
    const boardOn = WATCH_BOARD_KEYS.some((key) => nextBoards[key]);
    const customOn = customs.some((site) => site.enabled);
    user.jobSitesConfirmed = boardOn || customOn;
    user.markModified("watchBoards");
    user.markModified("customJobSites");
    await user.save();
    return json(payload(user));
  });
}
