import { createHash, timingSafeEqual } from "node:crypto";

/** True only for the exact string "true". Missing or "false" keeps the bypass off. */
export function isDevLoginEnabled() {
  return process.env.ENABLE_DEV_LOGIN === "true";
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

/** Compare the submitted QA email and password. Never logs either value. */
export function devCredentialsMatch(email: unknown, password: unknown) {
  if (!isDevLoginEnabled()) return false;
  const expectedEmail = process.env.DEV_LOGIN_EMAIL?.trim().toLowerCase() ?? "";
  const expectedSecret = process.env.DEV_LOGIN_SECRET ?? "";
  if (!expectedEmail || !expectedSecret) return false;
  if (typeof email !== "string" || typeof password !== "string") return false;
  const emailOk = timingSafeEqual(digest(email.trim().toLowerCase()), digest(expectedEmail));
  const secretOk = timingSafeEqual(digest(password), digest(expectedSecret));
  return emailOk && secretOk;
}
