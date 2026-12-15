import assert from "node:assert/strict";
import test from "node:test";
import {
  commitMailApplicationWrite,
  decideMailApplicationGate,
  isApplicationReceivedAck,
} from "../src/lib/applications";
import { PROMPTS } from "../src/lib/prompts";
import { MAIL_CLASSIFIER_FIXTURES } from "./fixtures/mail-classifier-fixtures";

test("classify prompt marks job-site noise as other and tightens update", () => {
  assert.match(PROMPTS.classify, /job alerts/i);
  assert.match(PROMPTS.classify, /profile was viewed/i);
  assert.match(PROMPTS.classify, /recommended jobs/i);
  assert.match(PROMPTS.classify, /application the candidate has already made/i);
  assert.match(PROMPTS.classify, /invite:/);
  assert.match(PROMPTS.classify, /interview:/);
});

test("fixtures cover alerts, acks, interviews, rejections, and reschedules", () => {
  assert.ok(MAIL_CLASSIFIER_FIXTURES.length >= 48);
  const kinds = new Set(MAIL_CLASSIFIER_FIXTURES.map((row) => row.kind));
  for (const kind of [
    "job_alert",
    "profile_viewed",
    "recommended",
    "application_received",
    "interview",
    "rejection",
    "reschedule",
  ] as const) {
    assert.ok(kinds.has(kind), `missing kind ${kind}`);
  }
  const interviewAsOther = MAIL_CLASSIFIER_FIXTURES.filter(
    (row) => row.kind === "interview" && row.expectedLabel === "other",
  );
  assert.equal(interviewAsOther.length, 0);
});

test("job alert / profile-viewed / recommended-jobs create no Application", () => {
  for (const row of MAIL_CLASSIFIER_FIXTURES.filter((mail) =>
    ["job_alert", "profile_viewed", "recommended"].includes(mail.kind),
  )) {
    const decision = decideMailApplicationGate({
      label: "other",
      company: "Naukri",
      role: "Software Engineer",
      confidence: 0.95,
      subject: row.subject,
      summary: row.body.slice(0, 200),
      hasExisting: false,
    });
    assert.equal(decision.action, "skip", row.id);
    assert.equal(decision.reason, "label_other");
  }
});

test("label other never creates even with company and role", () => {
  const decision = decideMailApplicationGate({
    label: "other",
    company: "Contoso",
    role: "SDE",
    confidence: 1,
    hasExisting: false,
  });
  assert.deepEqual(decision, { action: "skip", reason: "label_other" });
});

test("no company extracted creates nothing", () => {
  for (const label of ["invite", "interview", "update", "rejection"] as const) {
    const decision = decideMailApplicationGate({
      label,
      company: null,
      role: "Engineer",
      confidence: 0.9,
      hasExisting: false,
      subject: "We received your application",
      summary: "Thanks for applying. Application received.",
    });
    assert.equal(decision.action, "skip", label);
    assert.equal(decision.reason, "no_company");
  }
});

test("update with no row and low confidence creates nothing", () => {
  const decision = decideMailApplicationGate({
    label: "update",
    company: "Contoso",
    role: "Software Engineer",
    confidence: 0.55,
    subject: "We received your application",
    summary: "Thank you for applying. Application received.",
    hasExisting: false,
  });
  assert.deepEqual(decision, { action: "skip", reason: "update_no_row_low_confidence" });
});

test("update with no row and unclear text creates nothing", () => {
  assert.equal(isApplicationReceivedAck("Your profile looks strong"), false);
  const decision = decideMailApplicationGate({
    label: "update",
    company: "Contoso",
    role: "Software Engineer",
    confidence: 0.95,
    subject: "Quick note",
    summary: "Your profile looks strong for future roles.",
    hasExisting: false,
  });
  assert.deepEqual(decision, { action: "skip", reason: "update_no_row_not_ack" });
});

test("update with clear acknowledgement and high confidence creates applied", () => {
  const decision = decideMailApplicationGate({
    label: "update",
    company: "Northwind Labs",
    role: "Backend Engineer",
    confidence: 0.9,
    subject: "We received your application — Backend Engineer",
    summary: "Thank you for applying. We have received your application.",
    hasExisting: false,
  });
  assert.deepEqual(decision, { action: "upsert", status: "applied" });
});

test("update with existing matching row upserts via nextStatus path", () => {
  const decision = decideMailApplicationGate({
    label: "update",
    company: "Contoso",
    role: "Platform Engineer",
    confidence: 0.4,
    subject: "Under review",
    summary: "Still reviewing.",
    hasExisting: true,
  });
  assert.deepEqual(decision, { action: "upsert", status: "applied" });
});

test("rejection with no row creates nothing", () => {
  const decision = decideMailApplicationGate({
    label: "rejection",
    company: "Fabrikam",
    role: "React Developer",
    confidence: 0.95,
    subject: "Application update",
    summary: "We will not be moving forward.",
    hasExisting: false,
  });
  assert.deepEqual(decision, { action: "skip", reason: "rejection_no_row" });
});

test("rejection with existing row still upserts rejected", () => {
  const decision = decideMailApplicationGate({
    label: "rejection",
    company: "Fabrikam",
    role: "React Developer",
    confidence: 0.95,
    hasExisting: true,
  });
  assert.deepEqual(decision, { action: "upsert", status: "rejected" });
});

test("invite or interview with no row creates as today", () => {
  assert.deepEqual(
    decideMailApplicationGate({
      label: "invite",
      company: "Contoso",
      role: "Senior Frontend Engineer",
      confidence: 0.8,
      hasExisting: false,
    }),
    { action: "upsert", status: "recruiter_outreach" },
  );
  assert.deepEqual(
    decideMailApplicationGate({
      label: "interview",
      company: "Northwind Labs",
      role: "Backend Engineer",
      confidence: 0.85,
      hasExisting: false,
    }),
    { action: "upsert", status: "interview" },
  );
});

test("a failed write leaves the mail unprocessed", async () => {
  const decision = decideMailApplicationGate({
    label: "interview",
    company: "Contoso",
    role: "SDE",
    confidence: 0.9,
    hasExisting: false,
  });
  const failed = await commitMailApplicationWrite(decision, async () => {
    throw new Error("db write failed");
  });
  assert.equal(failed.markProcessed, false);
  assert.equal(failed.result, null);

  const skipped = await commitMailApplicationWrite(
    { action: "skip", reason: "label_other" },
    async () => {
      throw new Error("should not write");
    },
  );
  assert.equal(skipped.markProcessed, true);

  const ok = await commitMailApplicationWrite(decision, async () => ({ id: "app-1" }));
  assert.equal(ok.markProcessed, true);
  assert.deepEqual(ok.result, { id: "app-1" });
});
