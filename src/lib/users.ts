import { encryptString } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";
import { getOrCreateProfile } from "@/lib/profile";
import { PLANS } from "@/lib/plans";
import { trySyncSchedules } from "@/lib/queue";
import { addMonths, defaultMailTimes } from "@/lib/schedule";
import { gmailState } from "@/lib/me-view";
import { logSetupStep } from "@/lib/setup-log";

/** Local QA user. Refuses to run unless the dev-login flag is on. Does not attach Google tokens. */
export async function syncDevUser(email: string) {
  if (process.env.ENABLE_DEV_LOGIN !== "true") return null;
  const expected = process.env.DEV_LOGIN_EMAIL?.trim().toLowerCase();
  const normalized = email.trim().toLowerCase();
  if (!expected || normalized !== expected) return null;

  await connectDB();
  let user = await User.findOne({ email: normalized });
  if (!user) {
    user = await User.create({
      email: normalized,
      name: "Dev",
      plan: "free",
      credits: {
        balance: PLANS.free.monthlyCredits,
        monthlyAllowance: PLANS.free.monthlyCredits,
        resetAt: addMonths(new Date(), 1),
      },
      mailTimes: defaultMailTimes(),
    });
  }
  await getOrCreateProfile(String(user._id));
  await trySyncSchedules({
    userId: String(user._id),
    timezone: user.timezone,
    mailTimes: user.mailTimes,
  });
  return String(user._id);
}

export async function syncGoogleUser(input: {
  email?: string | null;
  name?: string | null;
  image?: string | null;
  googleSub?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  expiresAt?: number | null;
  scope?: string | null;
}) {
  if (!input.email) throw new Error("Google did not return an email address.");
  await connectDB();
  const email = input.email.toLowerCase();
  let user = await User.findOne({ email });
  const wasConnected = Boolean(user && gmailState(user.gmail).connected);
  const access = input.accessToken
    ? encryptString(input.accessToken, "TOKEN_ENCRYPTION_KEY")
    : null;
  const refresh = input.refreshToken
    ? encryptString(input.refreshToken, "TOKEN_ENCRYPTION_KEY")
    : null;

  if (!user) {
    user = await User.create({
      email,
      name: input.name ?? "",
      image: input.image ?? "",
      googleSub: input.googleSub ?? "",
      plan: "free",
      credits: {
        balance: PLANS.free.monthlyCredits,
        monthlyAllowance: PLANS.free.monthlyCredits,
        resetAt: addMonths(new Date(), 1),
      },
      mailTimes: defaultMailTimes(),
      gmail: {
        accessTokenEnc: access?.ciphertext ?? "",
        accessTokenIv: access?.iv ?? "",
        accessTokenTag: access?.authTag ?? "",
        refreshTokenEnc: refresh?.ciphertext ?? "",
        refreshTokenIv: refresh?.iv ?? "",
        refreshTokenTag: refresh?.authTag ?? "",
        expiresAt: input.expiresAt ? new Date(input.expiresAt * 1000) : undefined,
        email,
        scope: input.scope ?? "",
      },
    });
    await getOrCreateProfile(String(user._id));
  } else {
    user.name = input.name || user.name;
    user.image = input.image || user.image;
    user.googleSub = input.googleSub || user.googleSub;
    if (access) {
      user.gmail.accessTokenEnc = access.ciphertext;
      user.gmail.accessTokenIv = access.iv;
      user.gmail.accessTokenTag = access.authTag;
      user.gmail.expiresAt = input.expiresAt ? new Date(input.expiresAt * 1000) : undefined;
    }
    if (refresh) {
      user.gmail.refreshTokenEnc = refresh.ciphertext;
      user.gmail.refreshTokenIv = refresh.iv;
      user.gmail.refreshTokenTag = refresh.authTag;
    }
    user.gmail.email = email;
    user.gmail.scope = input.scope || user.gmail.scope;
    await user.save();
  }

  await trySyncSchedules({
    userId: String(user._id),
    timezone: user.timezone,
    mailTimes: user.mailTimes,
  });
  if (!wasConnected && gmailState(user.gmail).connected) await logSetupStep(String(user._id), "gmail");

  return String(user._id);
}
