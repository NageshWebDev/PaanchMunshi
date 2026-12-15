import { connectDB } from "@/lib/db";
import { emitEvent } from "@/lib/events";
import { gmailState } from "@/lib/me-view";
import { BotEvent, Profile, User } from "@/lib/models";

export type SetupLogStep = "gmail" | "resume" | "review";

const SOURCE = {
  gmail: "mail",
  resume: "resume",
  review: "resume",
} as const;

type ProfileBits = {
  resumeFileId?: unknown;
  personal?: { fullName?: string | null; email?: string | null } | null;
  experience?: { company?: string | null; title?: string | null }[] | null;
};

export function huntProfileReady(profile?: ProfileBits | null) {
  const personal = profile?.personal;
  return Boolean(
    personal?.fullName?.trim() &&
      personal.email?.trim() &&
      (profile?.experience ?? []).some((item) => item.company?.trim() || item.title?.trim()),
  );
}

export async function logSetupStep(userId: string, step: SetupLogStep) {
  await connectDB();
  const existing = await BotEvent.exists({ userId, type: "setup.done", "payload.step": step });
  if (existing) return;
  await emitEvent({
    userId,
    type: "setup.done",
    sourceBot: SOURCE[step],
    payload: { step },
  });
}

export async function recordFinishedSetup(userId: string) {
  await connectDB();
  const [user, profile] = await Promise.all([
    User.findById(userId).select("gmail.refreshTokenEnc gmail.refreshTokenIv gmail.refreshTokenTag").lean<{
      gmail?: {
        refreshTokenEnc?: string | null;
        refreshTokenIv?: string | null;
        refreshTokenTag?: string | null;
      };
    } | null>(),
    Profile.findOne({ userId }).select("resumeFileId personal experience").lean<ProfileBits | null>(),
  ]);
  if (gmailState(user?.gmail).connected) await logSetupStep(userId, "gmail");
  if (profile?.resumeFileId) await logSetupStep(userId, "resume");
  if (huntProfileReady(profile)) await logSetupStep(userId, "review");
}
