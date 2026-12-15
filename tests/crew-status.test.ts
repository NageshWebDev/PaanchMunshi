import assert from "node:assert/strict";
import test from "node:test";
import { crewChip, greetingSubheading, greetingTitle, setupHint } from "../src/lib/crew-status";

test("the heading follows the local time of day", () => {
  assert.equal(greetingTitle("Nagesh Tomer", "n@example.com", new Date(2026, 9, 24, 9)), "Good morning, Nagesh");
  assert.equal(greetingTitle("Nagesh Tomer", "n@example.com", new Date(2026, 9, 24, 14)), "Good afternoon, Nagesh");
  assert.equal(greetingTitle("Nagesh Tomer", "n@example.com", new Date(2026, 9, 24, 20)), "Good evening, Nagesh");
  assert.equal(greetingTitle("  ", "ada@example.com", new Date(2026, 9, 24, 9)), "Good morning, ada");
});

test("the setup line shortens as steps are finished", () => {
  const start = "Takes about 5 minutes. After that, your bots can read your inbox, tailor your resume and fill application forms for you.";
  assert.equal(setupHint(0), start);
  assert.equal(setupHint(1), start);
  assert.equal(setupHint(2), "Almost there. 3 more steps and your crew is fully set up.");
  assert.equal(setupHint(3), "Almost there. 2 more steps and your crew is fully set up.");
  assert.equal(setupHint(4), "One step left.");
});

test("the subheading stays general while setup is open", () => {
  assert.equal(greetingSubheading(true), "Your crew is ready. Finish setup to get the most out of it.");
  assert.equal(greetingSubheading(false), "Your crew is ready. Pick a bot to get started.");
});

test("a new user sees warnings and a finished user sees Ready", () => {
  const fresh = { gmail: false, resume: false, extension: false };
  const done = { gmail: true, resume: true, extension: true };
  assert.deepEqual(crewChip("mail", fresh), { label: "Needs Gmail", tone: "warning" });
  assert.deepEqual(crewChip("resume", fresh), { label: "Add resume", tone: "warning" });
  assert.deepEqual(crewChip("apply", fresh), { label: "Install extension", tone: "warning" });
  assert.deepEqual(crewChip("tracker", fresh), { label: "Ready", tone: "success" });
  assert.deepEqual(crewChip("interview", fresh), { label: "Coming soon", tone: "muted" });
  assert.deepEqual(crewChip("mail", done), { label: "Ready", tone: "success" });
  assert.deepEqual(crewChip("resume", done), { label: "Ready", tone: "success" });
  assert.deepEqual(crewChip("apply", done), { label: "Ready", tone: "success" });
});
