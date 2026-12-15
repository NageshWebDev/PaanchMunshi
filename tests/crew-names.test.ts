import assert from "node:assert/strict";
import test from "node:test";
import { APP_HEADING, APP_NAME, APP_TAGLINE, displayName } from "../src/lib/brand";
import { BOTS } from "../src/lib/bots";

test("brand and crew names are presentation only", () => {
  assert.equal(APP_NAME, "PaanchMunshi");
  assert.equal(displayName, APP_NAME);
  assert.equal(APP_HEADING, displayName);
  assert.equal(APP_TAGLINE, "Your job-hunt crew of five munshis.");
  assert.deepEqual(
    BOTS.map((bot) => [bot.id, bot.name, bot.role, bot.href, bot.accessory, bot.comingSoon]),
    [
      ["mail", "Daakiya", "Mail", "/desk/mail", "envelope", false],
      ["resume", "Darzi", "Resume", "/desk/resume", "scissors", false],
      ["apply", "Harkara", "Apply", "/desk/apply", "lightning", false],
      ["tracker", "Munim", "Tracker", "/desk/tracker", "ledger", false],
      ["interview", "Ustaad", "Interview", "/desk/interview", "star", true],
    ],
  );
});
