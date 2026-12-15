import assert from "node:assert/strict";
import test from "node:test";
import { parseMailTimes, timeToCron } from "../src/lib/schedule";
import { nextStatus } from "../src/lib/plans";

test("accepts up to ten unique times", () => {
  assert.deepEqual(parseMailTimes(["20:00", "08:00", "08:00"]), ["08:00", "20:00"]);
  assert.equal(timeToCron("08:05"), "5 8 * * *");
  assert.throws(() => parseMailTimes(["8:00"]), /HH:MM/);
  assert.throws(() => parseMailTimes(Array.from({ length: 11 }, (_, i) => `0${i}:00`.slice(-5))), /10/);
});

test("tracker status does not move backwards", () => {
  assert.equal(nextStatus("interview", "applied"), "interview");
  assert.equal(nextStatus("applied", "interview"), "interview");
  assert.equal(nextStatus("offer", "rejected"), "rejected");
  assert.equal(nextStatus("offer", "applied"), "offer");
  assert.equal(nextStatus(null, "recruiter_outreach"), "recruiter_outreach");
});
