import assert from "node:assert/strict";
import test from "node:test";
import { settingsSchema } from "../src/lib/schemas";

test("settings cannot change a plan", () => {
  assert.throws(() => settingsSchema.parse({ plan: "premium" }));
  const parsed = settingsSchema.parse({ timezone: "Asia/Kolkata", digestEmail: false, daakiyaCanSend: true });
  assert.equal(parsed.timezone, "Asia/Kolkata");
  assert.equal(parsed.daakiyaCanSend, true);
  assert.equal("plan" in parsed, false);
});
