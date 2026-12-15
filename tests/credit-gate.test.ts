import assert from "node:assert/strict";
import test from "node:test";
import { cheapestActionCost, composerBlocked, creditShortfall, turnCost } from "../src/lib/credit-gate";

test("the composer closes at zero and below the cheapest paid action", () => {
  assert.equal(cheapestActionCost("mail"), 1);
  assert.equal(cheapestActionCost("resume"), 5);
  assert.equal(cheapestActionCost("apply"), 2);
  assert.equal(cheapestActionCost("tracker"), 0);
  assert.equal(composerBlocked(0, "mail"), true);
  assert.equal(composerBlocked(0, "tracker"), true);
  assert.equal(composerBlocked(1, "mail"), false);
  assert.equal(composerBlocked(1, "apply"), true);
  assert.equal(composerBlocked(4, "resume"), true);
  assert.equal(composerBlocked(5, "resume"), false);
  assert.equal(composerBlocked(1, "tracker"), false);
});

test("a pricier action reports the shortfall and free turns stay free", () => {
  assert.equal(turnCost("mail", "draft a reply for Minnu about interview status"), 2);
  assert.equal(turnCost("mail", "draft a reply"), 0);
  assert.equal(turnCost("mail", "draft a mail for a HR"), 0);
  assert.equal(turnCost("mail", "Show drafts waiting for me"), 0);
  assert.equal(turnCost("mail", "send it"), 0);
  assert.equal(turnCost("mail", "draft and send a reply for Minnu"), 2);
  assert.equal(turnCost("mail", "who are you"), 0);
  assert.equal(turnCost("mail", "Check Gmail for job mail"), 1);
  assert.equal(turnCost("resume", "Tailor my resume to a job"), 5);
  assert.equal(turnCost("resume", "What does tailoring cost?"), 0);
  assert.equal(turnCost("apply", "Apply to Naukri jobs"), 2);
  assert.equal(turnCost("apply", "How does a batch work?"), 0);
  assert.equal(turnCost("tracker", "Log an application"), 0);
  assert.equal(creditShortfall(2, 1), "That needs 2 credits and you have 1.");
});
