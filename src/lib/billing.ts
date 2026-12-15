import { createHmac, timingSafeEqual } from "crypto";

/** HMAC-SHA256 of the raw body. The payment provider is not wired yet. */
export function signBillingBody(body: string, secret: string) {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function verifyBillingSignature(body: string, header: string | null) {
  const secret = process.env.BILLING_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const expected = signBillingBody(body, secret);
  const left = Buffer.from(header);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
