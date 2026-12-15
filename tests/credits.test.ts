import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/jobpilot_test";

test("credits deduct, refund, and reset", async () => {
  const { connectDB } = await import("../src/lib/db");
  const { User } = await import("../src/lib/models");
  const { refreshCreditsIfDue, reserveCredits, refundCredits, CreditsExhaustedError } =
    await import("../src/lib/credits");

  await connectDB();
  try {
  const email = `credits-${Date.now()}@jobpilot.test`;
  const resetAt = new Date(Date.now() - 60_000);
  const user = await User.create({
    email,
    plan: "free",
    credits: { balance: 4, monthlyAllowance: 50, resetAt },
  });
  const id = String(user._id);

  await refreshCreditsIfDue(id);
  const reset = await User.findById(id);
  assert.equal(reset?.credits.balance, 50);
  assert.ok((reset?.credits.resetAt.getTime() ?? 0) > Date.now());

  await reserveCredits(id, 5);
  const spent = await User.findById(id);
  assert.equal(spent?.credits.balance, 45);

  await refundCredits(id, 5);
  const refunded = await User.findById(id);
  assert.equal(refunded?.credits.balance, 50);

  await assert.rejects(() => reserveCredits(id, 10_000), CreditsExhaustedError);
  const unchanged = await User.findById(id);
  assert.equal(unchanged?.credits.balance, 50);

  await User.deleteOne({ _id: user._id });
  } finally {
    await mongoose.disconnect();
  }
});
