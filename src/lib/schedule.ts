import { DEFAULT_MAIL_TIMES, MAX_MAIL_TIMES } from "@/lib/plans";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseMailTimes(input: string[]) {
  const unique = [...new Set(input.map((value) => value.trim()))];
  if (unique.length < 1) {
    throw new Error("Add at least one mail check time.");
  }
  if (unique.length > MAX_MAIL_TIMES) {
    throw new Error(`You can set up to ${MAX_MAIL_TIMES} mail check times.`);
  }
  for (const time of unique) {
    if (!TIME_RE.test(time)) {
      throw new Error(`Use 24-hour HH:MM times. "${time}" is not valid.`);
    }
  }
  return unique.sort();
}

export function timeToCron(hhmm: string) {
  const match = TIME_RE.exec(hhmm);
  if (!match) throw new Error(`Invalid time ${hhmm}`);
  return `${Number(match[2])} ${Number(match[1])} * * *`;
}

export function defaultMailTimes() {
  return [...DEFAULT_MAIL_TIMES];
}

export function weekKey(date = new Date()) {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function addMonths(date: Date, months: number) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}
