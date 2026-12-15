import assert from "node:assert/strict";
import test from "node:test";
import {
  afterSiteError,
  answerForQuestion,
  APPLY_MAX_RETRIES,
  filterJob,
  naukriUrl,
  resumeMatch,
  shouldRequeue,
  type ApplyRules,
  type JobSnapshot,
  type ScreenProfile,
} from "../src/lib/apply-rules";
import { APPLY_CREDIT_COST } from "../src/lib/plans";

const rules: ApplyRules = {
  skills: ["TypeScript", "React"],
  locations: ["Bengaluru"],
  workMode: "hybrid",
  minCtcLakh: 18,
  minMatch: 50,
  excludedCompanies: ["Acme"],
  excludedStacks: ["PHP"],
};

function job(patch: Partial<JobSnapshot> = {}): JobSnapshot {
  return {
    company: "Northwind",
    role: "Frontend engineer",
    location: "Bengaluru",
    remote: false,
    ctcText: "24 LPA",
    description: "React and TypeScript",
    external: false,
    alreadyApplied: false,
    loginWall: false,
    captcha: false,
    otp: false,
    siteError: false,
    confirmed: false,
    ...patch,
  };
}

const profile: ScreenProfile = {
  currentCtc: "20 LPA",
  expectedCtc: "28 LPA",
  noticePeriod: "30 days",
  locations: ["Bengaluru"],
  workMode: "hybrid",
  willingToRelocate: false,
  currentCompany: "Toli",
  currentTitle: "Engineer",
  yearsOfExperience: "6",
  languages: [],
  otherAnswers: [{ question: "Are you open to shift work?", answer: "No" }],
  skillYears: [{ skill: "React", years: "4" }],
  minMatch: 50,
  excludedCompanies: [],
  excludedStacks: [],
  skills: ["React"],
  links: { linkedin: "", portfolio: "", github: "" },
  location: "Bengaluru",
};

test("naukri links are the only apply targets", () => {
  assert.equal(naukriUrl("https://www.naukri.com/job-listings-1"), "https://www.naukri.com/job-listings-1");
  assert.equal(naukriUrl("https://www.linkedin.com/jobs/view/1"), null);
  assert.equal(naukriUrl("http://www.naukri.com/job"), null);
});

test("filter skips external, excluded, pay, match, and location", () => {
  assert.deepEqual(filterJob(rules, job()), { ok: true });
  assert.equal(filterJob(rules, job({ external: true })).ok, false);
  assert.equal((filterJob(rules, job({ company: "Acme Labs" })) as { reason: string }).reason, "excluded company");
  assert.equal((filterJob(rules, job({ description: "PHP shop" })) as { reason: string }).reason, "excluded stack");
  assert.equal((filterJob(rules, job({ ctcText: "12 LPA" })) as { reason: string }).reason, "below minimum CTC");
  assert.equal((filterJob(rules, job({ description: "Java only", role: "Backend" })) as { reason: string }).reason, "resume match");
  assert.equal((filterJob(rules, job({ location: "Pune" })) as { reason: string }).reason, "location");
  assert.equal(filterJob(rules, job({ location: "Pune", remote: true })).ok, true);
  assert.equal(resumeMatch(["React"], job()), 100);
});

test("unknown and demographic questions are not guessed", () => {
  assert.deepEqual(answerForQuestion("Expected CTC", [], profile), { answer: "28 LPA" });
  assert.deepEqual(answerForQuestion("Years of experience in React", [], profile), { answer: "4" });
  assert.deepEqual(answerForQuestion("Are you open to shift work?", [], profile), { answer: "No" });
  assert.deepEqual(answerForQuestion("Visa status", [], profile), { unknown: true });
  assert.deepEqual(answerForQuestion("Gender", ["Female", "Male"], profile), { demographic: true });
  assert.deepEqual(answerForQuestion("Notice period", ["15 days", "60 days"], profile), { unknown: true });
});

test("a crashed apply is requeued and site errors stop after two retries", () => {
  const now = new Date("2026-10-25T06:00:00.000Z");
  assert.equal(shouldRequeue("applying", new Date("2026-10-25T05:00:00.000Z"), now), true);
  assert.equal(shouldRequeue("applied", new Date("2026-10-25T05:00:00.000Z"), now), false);
  assert.equal(shouldRequeue("applying", new Date("2026-10-25T07:00:00.000Z"), now), false);
  assert.deepEqual(afterSiteError(0), { state: "queued", reason: "", retries: 1 });
  assert.deepEqual(afterSiteError(1), { state: "queued", reason: "", retries: 2 });
  assert.equal(afterSiteError(APPLY_MAX_RETRIES).state, "blocked");
  assert.equal(APPLY_CREDIT_COST, 2);
});
