import { auth } from "@/auth";
import { tokenHash } from "@/lib/crypto";
import { refreshCreditsIfDue } from "@/lib/credits";
import { connectDB } from "@/lib/db";
import { readWatchBoards, type WatchBoards } from "@/lib/mail-query";
import { User } from "@/lib/models";

export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  await connectDB();
  await refreshCreditsIfDue(session.user.id);
  return User.findById(session.user.id);
}

export async function requireExtensionUser(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  await connectDB();
  const user = await User.findOne({ extensionTokenHash: tokenHash(token) });
  if (!user?.extensionTokenExpiresAt || user.extensionTokenExpiresAt.getTime() <= Date.now()) {
    return null;
  }
  await refreshCreditsIfDue(String(user._id));
  const seen = user.extensionLastSeenAt?.getTime() ?? 0;
  if (Date.now() - seen > 60 * 60 * 1000) {
    user.extensionLastSeenAt = new Date();
    await user.save();
  }
  return User.findById(user._id);
}

export function publicUser(user: {
  _id: { toString(): string };
  email: string;
  name?: string | null;
  image?: string | null;
  plan: string;
  credits: { balance: number; monthlyAllowance: number; resetAt: Date };
  timezone: string;
  mailTimes: string[];
  digestEmail?: boolean | null;
  daakiyaCanSend?: boolean | null;
  watchBoards?: Partial<WatchBoards> | null;
  gmail?: { refreshTokenEnc?: string | null };
  extensionTokenHash?: string | null;
  extensionTokenExpiresAt?: Date | null;
  lastMailCheckAt?: Date | null;
}) {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name ?? "",
    image: user.image ?? "",
    plan: user.plan,
    credits: user.credits.balance,
    allowance: user.credits.monthlyAllowance,
    resetAt: user.credits.resetAt.toISOString(),
    timezone: user.timezone,
    mailTimes: user.mailTimes,
    digestEmail: user.digestEmail !== false,
    daakiyaCanSend: user.daakiyaCanSend === true,
    watchBoards: readWatchBoards(user.watchBoards),
    gmailConnected: Boolean(user.gmail?.refreshTokenEnc),
    hasExtensionToken: Boolean(
      user.extensionTokenHash &&
        user.extensionTokenExpiresAt &&
        user.extensionTokenExpiresAt.getTime() > Date.now(),
    ),
    lastMailCheckAt: user.lastMailCheckAt ? user.lastMailCheckAt.toISOString() : null,
  };
}
