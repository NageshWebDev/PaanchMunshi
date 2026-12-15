import assert from "node:assert/strict";
import test from "node:test";
import { appEntry, greetingExit, homeAfterSetup, isSetupCompleteFrom, type SetupFacts } from "../src/lib/setup-steps";

const done: SetupFacts = {
  gmail: true,
  resume: true,
  fullName: "Ada",
  email: "ada@example.com",
  experience: [{ company: "Acme", title: "Engineer" }],
  triedAction: true,
  hasApplication: true,
  jobSites: true,
};

test("setup is complete only when all six steps are done", () => {
  assert.equal(isSetupCompleteFrom(done), true);
  assert.equal(isSetupCompleteFrom({ ...done, gmail: false }), false);
  assert.equal(isSetupCompleteFrom({ ...done, resume: false }), false);
  assert.equal(isSetupCompleteFrom({ ...done, fullName: "  " }), false);
  assert.equal(isSetupCompleteFrom({ ...done, email: "" }), false);
  assert.equal(isSetupCompleteFrom({ ...done, experience: [{ company: " ", title: "" }] }), false);
  assert.equal(isSetupCompleteFrom({ ...done, jobSites: false }), false);
  assert.equal(isSetupCompleteFrom({ ...done, triedAction: false }), false);
  assert.equal(isSetupCompleteFrom({ ...done, hasApplication: false }), false);
});

test("back links open Activity", () => {
  assert.deepEqual(homeAfterSetup(), { href: "/desk/roznamcha", label: "Back to Activity log" });
});

test("incomplete setup opens greeting, then greeting waits until it is seen", () => {
  assert.equal(appEntry(false, false), "/desk/greeting");
  assert.equal(appEntry(false, true, "mail"), "/desk/greeting");
  assert.equal(appEntry(true, false), "/desk/greeting");
  assert.equal(appEntry(true, true), "/desk/roznamcha");
  assert.equal(appEntry(true, true, "resume"), "/desk?bot=resume");
  assert.equal(appEntry(true, true, "interview"), "/desk/roznamcha");
});

test("greeting exits only to Activity or an open munshi", () => {
  assert.equal(greetingExit("/desk/roznamcha"), "/desk/roznamcha");
  assert.equal(greetingExit("/desk?bot=mail"), "/desk?bot=mail");
  assert.equal(greetingExit("/desk?bot=interview"), "/desk/roznamcha");
  assert.equal(greetingExit("https://evil.example/desk?bot=mail"), "/desk/roznamcha");
  assert.equal(greetingExit("/desk/profile"), "/desk/roznamcha");
});
