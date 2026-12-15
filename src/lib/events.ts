import type { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { BotEvent, BotTask } from "@/lib/models";

export type BotEventInput = {
  userId: string;
  type:
    | "interview.detected"
    | "rejection.detected"
    | "application.logged"
    | "application.updated"
    | "application.filled"
    | "followup.logged"
    | "draft.created"
    | "resume.tailored"
    | "setup.done"
    | "agent.turn";
  sourceBot: "mail" | "resume" | "apply" | "tracker" | "interview";
  targetBot?: "mail" | "resume" | "apply" | "tracker" | "interview";
  payload?: Record<string, unknown>;
  applicationId?: string | null;
};

function interviewDate(value: string) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export async function emitEvent(input: BotEventInput) {
  await connectDB();
  const event = await BotEvent.create({
    userId: input.userId,
    type: input.type,
    sourceBot: input.sourceBot,
    targetBot: input.targetBot ?? "",
    payload: input.payload ?? {},
    applicationId: input.applicationId || undefined,
    status: "handled",
  });

  if (input.type === "interview.detected") {
    const company = String(input.payload?.company ?? "A company");
    const role = String(input.payload?.role ?? "a role");
    const when = String(input.payload?.date ?? "");
    const existing = await BotTask.findOne({
      userId: input.userId,
      bot: "interview",
      type: "prep",
      status: "open",
      applicationId: input.applicationId || undefined,
    });
    if (!existing) {
      await BotTask.create({
        userId: input.userId,
        bot: "interview",
        type: "prep",
        title: `Interview prep: ${role} at ${company}`,
        detail: when
          ? `Mail bot found an interview for ${when}. The interview coach is not built yet — this task is waiting for it.`
          : "Mail bot found an interview. The interview coach is not built yet — this task is waiting for it.",
        payload: input.payload ?? {},
        applicationId: input.applicationId || undefined,
        dueAt: interviewDate(when),
      });
    }
  }

  return event;
}

export async function openTasks(userId: string, bot?: string) {
  await connectDB();
  const query: { userId: string; status: "open"; bot?: string } = {
    userId,
    status: "open",
  };
  if (bot) query.bot = bot;
  return BotTask.find(query).sort({ dueAt: 1, createdAt: -1 }).limit(50);
}

export function idOf(value: Types.ObjectId | string | undefined | null) {
  return value ? String(value) : "";
}
