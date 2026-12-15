import type { Types } from "mongoose";
import { BOTS, type BotActivity, type BotId, type BotLive, type BotStatus } from "@/lib/bots";
import { getQueue } from "@/lib/queue";
import { BotEvent, BotTask, Digest, MailDraft } from "@/lib/models";
import { expireStaleStatusProposals } from "@/lib/status-proposals";

const WORKING_MS = 15_000;

type Stamp = { text: string; at: Date; id: string };

type EventRow = {
  _id: Types.ObjectId;
  type: string;
  sourceBot: string;
  targetBot?: string;
  payload?: unknown;
  createdAt?: Date;
};

type TaskRow = {
  _id: Types.ObjectId;
  bot: string;
  title: string;
  status: string;
  createdAt?: Date;
};

export function statusFor(input: {
  id: BotId;
  openTasks: number;
  pendingDrafts: number;
  lastActionAt: Date | null;
  gmailConnected: boolean;
  now: Date;
}): BotStatus {
  if (input.openTasks > 0) return "needs-you";
  if (input.id === "mail" && input.pendingDrafts > 0) return "needs-you";
  if (input.lastActionAt && input.now.getTime() - input.lastActionAt.getTime() < WORKING_MS) {
    return "working";
  }
  if (input.id === "interview") return "sleeping";
  if (input.id === "mail" && !input.gmailConnected) return "sleeping";
  return "idle";
}

function tzParts(date: Date, timeZone: string) {
  const bag: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date)) {
    bag[part.type] = part.value;
  }
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: Number(bag.hour === "24" ? "0" : bag.hour),
    minute: Number(bag.minute),
    second: Number(bag.second),
    weekday: bag.weekday ?? "Sun",
  };
}

function zoneOffsetMs(date: Date, timeZone: string) {
  const parts = tzParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - date.getTime();
}

export function zonedTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset = zoneOffsetMs(new Date(guess), timeZone);
  const local = new Date(guess - offset);
  const check = zoneOffsetMs(local, timeZone);
  return check === offset ? local : new Date(guess - check);
}

function addCalendarDay(year: number, month: number, day: number) {
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

export function nextZonedDaily(now: Date, timeZone: string, hour: number, minute: number) {
  const today = tzParts(now, timeZone);
  const when = zonedTime(today.year, today.month, today.day, hour, minute, timeZone);
  if (when.getTime() > now.getTime()) return when;
  const tomorrow = addCalendarDay(today.year, today.month, today.day);
  return zonedTime(tomorrow.year, tomorrow.month, tomorrow.day, hour, minute, timeZone);
}

export function nextZonedWeekly(
  now: Date,
  timeZone: string,
  weekday: string,
  hour: number,
  minute: number,
) {
  let cursor = tzParts(now, timeZone);
  for (let step = 0; step < 8; step += 1) {
    const when = zonedTime(cursor.year, cursor.month, cursor.day, hour, minute, timeZone);
    if (cursor.weekday === weekday && when.getTime() > now.getTime()) return when;
    const next = addCalendarDay(cursor.year, cursor.month, cursor.day);
    cursor = tzParts(zonedTime(next.year, next.month, next.day, 12, 0, timeZone), timeZone);
  }
  return zonedTime(cursor.year, cursor.month, cursor.day, hour, minute, timeZone);
}

function formatRun(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function companyOf(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("company" in payload)) return "";
  const company = (payload as { company?: unknown }).company;
  return typeof company === "string" ? company.trim() : "";
}

function eventText(event: EventRow) {
  const company = companyOf(event.payload);
  const base =
    event.type === "interview.detected"
      ? "Spotted an interview"
      : event.type === "rejection.detected"
        ? "Filed a rejection"
        : event.type === "application.logged"
          ? "Logged an application"
          : event.type === "application.updated"
            ? "Updated an application"
            : event.type === "resume.tailored"
              ? "Tailored a resume"
              : event.type === "draft.created"
                ? "Drafted a reply"
                : event.type === "application.filled"
                  ? "Filled an application"
                  : event.type === "followup.logged"
                    ? "Logged a follow-up"
                    : event.type.replaceAll(".", " ");
  return company ? `${base} · ${company}` : base;
}

function belongsTo(botId: BotId, event: EventRow) {
  return event.sourceBot === botId || event.targetBot === botId;
}

async function schedulerNext(ids: string[]) {
  const found = new Map<string, number>();
  if (!ids.length || !process.env.REDIS_URL) return found;
  try {
    const queue = getQueue();
    await Promise.race([
      Promise.all(
        ids.map(async (id) => {
          const row = await queue.getJobScheduler(id);
          if (typeof row?.next !== "number") return;
          found.set(id, row.next < 1e12 ? row.next * 1000 : row.next);
        }),
      ),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error("scheduler lookup timed out")), 2000);
      }),
    ]);
  } catch (error) {
    console.error(error);
  }
  return found;
}

function earliest(ids: string[], next: Map<string, number>) {
  let best: number | null = null;
  for (const id of ids) {
    const value = next.get(id);
    if (value == null) continue;
    if (best == null || value < best) best = value;
  }
  return best;
}

function nextMailCheck(times: string[], timeZone: string, now: Date) {
  let best: Date | null = null;
  for (const time of times) {
    const [hour, minute] = time.split(":").map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;
    const when = nextZonedDaily(now, timeZone, hour, minute);
    if (!best || when < best) best = when;
  }
  return best;
}

function toActivity(rows: Stamp[]): BotActivity[] {
  return [...rows]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 8)
    .map((row) => ({ id: row.id, text: row.text, at: row.at.toISOString() }));
}

export async function loadBotBoard(user: {
  _id: Types.ObjectId;
  timezone?: string | null;
  mailTimes?: string[] | null;
  schedulerIds?: string[] | null;
  gmail?: { refreshTokenEnc?: string | null } | null;
}): Promise<BotLive[]> {
  const userId = user._id;
  const timeZone = user.timezone || "Asia/Kolkata";
  const mailTimes = user.mailTimes?.length ? user.mailTimes : ["08:00", "20:00"];
  const schedulerIds = user.schedulerIds ?? [];
  const now = new Date();
  const gmailConnected = Boolean(user.gmail?.refreshTokenEnc);

  // Drop expired status proposals so Munim does not stay on "needs you" from stale items.
  await expireStaleStatusProposals(String(userId), now);

  const [events, tasks, openCounts, pendingDrafts, digest, scheduled] = await Promise.all([
    BotEvent.find({ userId }).sort({ createdAt: -1 }).limit(80).lean<EventRow[]>(),
    BotTask.find({ userId }).sort({ createdAt: -1 }).limit(40).lean<TaskRow[]>(),
    BotTask.aggregate<{ _id: string; n: number }>([
      { $match: { userId, status: "open" } },
      { $group: { _id: "$bot", n: { $sum: 1 } } },
    ]),
    MailDraft.countDocuments({ userId, status: "pending" }),
    Digest.findOne({ userId, kind: "mail" }).sort({ createdAt: -1 }).lean<{
      _id: Types.ObjectId;
      createdAt?: Date;
    } | null>(),
    schedulerNext(schedulerIds),
  ]);

  const openByBot = new Map(openCounts.map((row) => [row._id, row.n]));
  const mailIds = schedulerIds.filter((id) => id.includes(":mail:"));
  const trackerIds = schedulerIds.filter((id) => id.endsWith(":weekly") || id.endsWith(":followup"));
  const mailFromQueue = earliest(mailIds, scheduled);
  const trackerFromQueue = earliest(trackerIds, scheduled);
  const mailFallback = nextMailCheck(mailTimes, timeZone, now);
  const trackerFallback = [
    nextZonedDaily(now, timeZone, 9, 15),
    nextZonedWeekly(now, timeZone, "Sun", 18, 0),
  ].sort((a, b) => a.getTime() - b.getTime())[0];

  const nextByBot = new Map<BotId, Date | null>([
    ["mail", mailFromQueue ? new Date(mailFromQueue) : mailFallback],
    ["resume", null],
    ["apply", null],
    ["tracker", trackerFromQueue ? new Date(trackerFromQueue) : trackerFallback],
    ["interview", null],
  ]);

  return BOTS.map((bot) => {
    const stamps: Stamp[] = [];
    for (const event of events) {
      if (!event.createdAt || !belongsTo(bot.id, event)) continue;
      if (event.sourceBot !== bot.id && event.targetBot === bot.id) {
        stamps.push({
          id: `event-${String(event._id)}`,
          text: `Handoff: ${eventText(event)}`,
          at: event.createdAt,
        });
        continue;
      }
      stamps.push({
        id: `event-${String(event._id)}`,
        text: eventText(event),
        at: event.createdAt,
      });
    }
    for (const task of tasks) {
      if (task.bot !== bot.id || !task.createdAt) continue;
      stamps.push({ id: `task-${String(task._id)}`, text: task.title, at: task.createdAt });
    }
    if (bot.id === "mail" && digest?.createdAt) {
      stamps.push({ id: `digest-${String(digest._id)}`, text: "Checked Gmail", at: digest.createdAt });
    }
    stamps.sort((a, b) => b.at.getTime() - a.at.getTime());
    const latest = stamps[0] ?? null;
    const next = nextByBot.get(bot.id) ?? null;
    return {
      id: bot.id,
      status: statusFor({
        id: bot.id,
        openTasks: openByBot.get(bot.id) ?? 0,
        pendingDrafts,
        lastActionAt: latest?.at ?? null,
        gmailConnected,
        now,
      }),
      lastAction: latest ? { text: latest.text, at: latest.at.toISOString() } : null,
      nextRunAt: next ? next.toISOString() : null,
      nextRunLabel: next ? formatRun(next, timeZone) : null,
      activity: toActivity(stamps),
    };
  });
}
