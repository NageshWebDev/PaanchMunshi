import { cache } from "react";
import { connectDB } from "@/lib/db";
import { Application, Profile, Usage, User } from "@/lib/models";
import {
  buildSetup,
  gmailState,
  planTier,
  profileCompleteness,
  type Me,
  type ProfileScoreInput,
} from "@/lib/me-view";
import { requireUser } from "@/lib/session";
import { readCustomJobSites, readWatchBoards } from "@/lib/mail-query";

type GmailBits = {
  refreshTokenEnc?: string | null;
  refreshTokenIv?: string | null;
  refreshTokenTag?: string | null;
  accessTokenEnc?: string | null;
  email?: string | null;
};

export const getMe = cache(async (): Promise<Me | null> => {
  const user = await requireUser();
  if (!user) return null;
  await connectDB();
  const userId = String(user._id);
  const [gmailUser, profile, tried, application] = await Promise.all([
    User.findById(userId)
      .select("gmail.refreshTokenEnc gmail.refreshTokenIv gmail.refreshTokenTag gmail.accessTokenEnc gmail.email")
      .lean<{ gmail?: GmailBits } | null>(),
    Profile.findOne({ userId })
      .select("resumeFileId personal experience skills education screening")
      .lean<(ProfileScoreInput & { resumeFileId?: unknown }) | null>(),
    Usage.exists({ userId, task: { $in: ["email_draft", "resume_tailor"] }, ok: true }),
    Application.exists({ userId }),
  ]);
  const gmail = gmailState(gmailUser?.gmail);
  const personal = profile?.personal;
  const profileReady = Boolean(
    personal?.fullName?.trim() &&
      personal.email?.trim() &&
      (profile?.experience ?? []).some((item) => item.company?.trim() || item.title?.trim()),
  );
  return {
    name: user.name ?? "",
    email: user.email,
    image: user.image ?? "",
    plan: { tier: planTier(user.plan) },
    credits: {
      left: user.credits.balance,
      allowance: user.credits.monthlyAllowance,
      resetsAt: user.credits.resetAt.toISOString(),
    },
    setup: buildSetup({
      gmail: gmail.connected,
      resume: Boolean(profile?.resumeFileId),
      profileReady,
      jobSites: Boolean(user.jobSitesConfirmed) && Object.values(readWatchBoards(user.watchBoards)).some(Boolean),
      triedAction: Boolean(tried),
      hasApplication: Boolean(application),
    }),
    profileCompleteness: profileCompleteness(profile),
    jobSitesAdded: readCustomJobSites(user.customJobSites).length,
    jobBoardsOn: Object.values(readWatchBoards(user.watchBoards)).filter(Boolean).length,
    gmail,
    resumeUploaded: Boolean(profile?.resumeFileId),
    extensionConnected: Boolean(user.extensionLastSeenAt),
    greetingSeen: Boolean(user.greetingSeen),
    setupExpanded: typeof user.setupExpanded === "boolean" ? user.setupExpanded : null,
    lastBot: typeof user.lastBot === "string" ? user.lastBot : "",
  };
});
