import assert from "node:assert/strict";
import test from "node:test";
import { nextZonedDaily, nextZonedWeekly, statusFor } from "../src/lib/bot-status";

const now = new Date("2026-10-23T12:00:00.000Z");

test("bot status prefers a person waiting over a recent action", () => {
  assert.equal(
    statusFor({
      id: "mail",
      openTasks: 0,
      pendingDrafts: 1,
      lastActionAt: now,
      gmailConnected: true,
      now,
    }),
    "needs-you",
  );
  assert.equal(
    statusFor({
      id: "mail",
      openTasks: 0,
      pendingDrafts: 0,
      lastActionAt: now,
      gmailConnected: true,
      now,
    }),
    "working",
  );
  assert.equal(
    statusFor({
      id: "interview",
      openTasks: 0,
      pendingDrafts: 0,
      lastActionAt: null,
      gmailConnected: true,
      now,
    }),
    "sleeping",
  );
  assert.equal(
    statusFor({
      id: "resume",
      openTasks: 0,
      pendingDrafts: 0,
      lastActionAt: null,
      gmailConnected: true,
      now,
    }),
    "idle",
  );
});

test("next mail check uses the user timezone", () => {
  const evening = nextZonedDaily(now, "Asia/Kolkata", 20, 0);
  assert.equal(evening.toISOString(), "2026-10-23T14:30:00.000Z");
  const morning = nextZonedDaily(now, "Asia/Kolkata", 8, 0);
  assert.equal(morning.toISOString(), "2026-10-24T02:30:00.000Z");
  const weekly = nextZonedWeekly(now, "Asia/Kolkata", "Sun", 18, 0);
  assert.equal(weekly.toISOString(), "2026-10-25T12:30:00.000Z");
});
