import assert from "node:assert/strict";
import test from "node:test";
import { buildSetup, creditLevel, creditRatio, formatReset, gmailState, planTier, profileCompleteness, remainingSetupMinutes } from "../src/lib/me-view";

const ready = {
  gmail: true,
  resume: true,
  profileReady: true,
  jobSites: true,
  triedAction: true,
  hasApplication: true,
};

test("credits read healthy, warning, and empty", () => {
  assert.equal(creditLevel(50, 50), "healthy");
  assert.equal(creditLevel(8, 50), "warning");
  assert.equal(creditLevel(0, 50), "destructive");
  assert.equal(creditRatio(75, 50), 1);
  assert.equal(creditRatio(0, 50), 0);
});

test("each plan tier keeps its own label", () => {
  assert.equal(planTier("free"), "free");
  assert.equal(planTier("pro"), "pro");
  assert.equal(planTier("premium"), "premium");
  assert.equal(planTier("other"), "free");
});

test("the setup card is only present while a step is open", () => {
  const none = buildSetup({
    gmail: false,
    resume: false,
    profileReady: false,
    jobSites: false,
    triedAction: false,
    hasApplication: false,
  });
  const one = buildSetup({ gmail: true, resume: false, profileReady: false, jobSites: false, triedAction: false, hasApplication: false });
  const two = buildSetup({ gmail: true, resume: false, profileReady: false, jobSites: true, triedAction: false, hasApplication: false });
  const three = buildSetup({ gmail: true, resume: true, profileReady: true, jobSites: true, triedAction: false, hasApplication: false });
  const open = buildSetup({ ...ready, gmail: false });
  assert.equal(none.steps.filter((step) => step.done).length, 0);
  assert.equal(none.steps.length, 6);
  assert.equal(none.steps.find((step) => !step.done)?.label, "Connect Gmail");
  assert.equal(remainingSetupMinutes(none.steps), 7);
  assert.equal(one.steps.filter((step) => step.done).length, 1);
  assert.equal(one.steps.find((step) => !step.done)?.label, "Pick job sites to watch");
  assert.equal(one.steps.find((step) => step.key === "sites")?.href, "/desk/job-sites");
  assert.equal(two.steps.find((step) => !step.done)?.label, "Upload resume");
  assert.equal(three.steps.filter((step) => step.done).length, 4);
  assert.equal(three.steps.find((step) => !step.done)?.key, "try");
  assert.equal(open.steps.filter((step) => step.done).length, 5);
  assert.equal(open.next?.cta, "Connect Gmail");
  assert.equal(buildSetup(ready).next, undefined);
  assert.equal(remainingSetupMinutes(buildSetup(ready).steps), 0);
  assert.equal(none.steps[1]?.key, "sites");
  assert.equal(none.steps[2]?.description, "We read it and fill your hunt profile. You review everything before it's saved.");
});

test("gmail status distinguishes connected, missing, and reconnect", () => {
  assert.deepEqual(gmailState({ refreshTokenEnc: "a", refreshTokenIv: "b", refreshTokenTag: "c" }), {
    connected: true,
    needsReconnect: false,
  });
  assert.deepEqual(gmailState({}), { connected: false, needsReconnect: false });
  assert.deepEqual(gmailState({ email: "ada@example.com" }), { connected: false, needsReconnect: true });
});

test("a full hunt profile is 100 percent and a blank one is 0", () => {
  assert.equal(profileCompleteness(null), 0);
  assert.equal(
    profileCompleteness({
      personal: {
        fullName: "Ada",
        email: "ada@example.com",
        phone: "1",
        location: "Pune",
        headline: "Engineer",
        summary: "Builds things",
        linkedin: "https://linkedin.com/in/ada",
      },
      experience: [{ company: "Acme", title: "Engineer" }],
      skills: ["TypeScript"],
      education: [{ school: "SPPU" }],
      screening: { noticePeriod: "30 days" },
    }),
    100,
  );
});

test("reset dates stay short", () => {
  assert.equal(formatReset("2026-11-01T00:00:00.000Z"), "1 Nov");
});
