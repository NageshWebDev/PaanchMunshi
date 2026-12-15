import assert from "node:assert/strict";
import test from "node:test";
import { daakiyaIntent } from "../src/lib/daakiya-chat";
import { buildMailResults, mailResultsSchema, mailResultsSummary, pickDraftThread } from "../src/lib/mail-results";
import { mailRelevance, roleFocus } from "../src/lib/mail-query";

const from = "Naukri <alerts@naukri.com>";

test("full stack this month is mail_results with exact, related, and no bulk applied", () => {
  const ask = "Any job mail related to full stack developer this month?";
  const intent = daakiyaIntent(ask, new Date("2026-10-25T00:00:00+05:30"));
  assert.equal(intent.kind, "check");
  const focus = roleFocus(ask);
  assert.ok(focus);
  const subjects = [
    { subject: "✉️ Job | Full-stack Engineer in Chennai", snippet: "" },
    { subject: "New Node Js jobs in Bengaluru / Bangalore matching your search - Salary up to Rs 13LPA", snippet: "" },
    { subject: "New Senior React Developer jobs in Bengaluru / Bangalore matching your search", snippet: "" },
    { subject: "You applied for 32 jobs on 13 Oct", snippet: "You applied for 32 jobs" },
    { subject: "✉️ Job | Software Development Engineer II - Fullstack in Bengaluru", snippet: "" },
  ];
  const rows = subjects.flatMap((row, index) => {
    const relevance = mailRelevance({ ...row, from }, focus);
    if (relevance === "skip") return [];
    return [
      {
        id: `m${index}`,
        subject: row.subject,
        from,
        snippet: row.snippet,
        date: "2026-10-13T08:00:00.000Z",
        relevance,
        bucket: "alert" as const,
      },
    ];
  });
  const results = buildMailResults({
    label: "this month",
    topic: focus?.topic,
    keywords: focus?.needles,
    relatedLabel: focus?.relatedLabel,
    rows: [
      ...rows,
      {
        id: "bulk",
        subject: "You applied for 32 jobs on 13 Oct",
        from,
        snippet: "You applied for 32 jobs",
        relevance: "exact",
        bucket: "applied",
      },
    ],
  });
  assert.equal(mailResultsSchema.safeParse(results).success, true);
  assert.equal(results.kind, "mail_results");
  assert.equal(results.counts.exact, 2);
  assert.equal(results.counts.related, 2);
  assert.equal(results.counts.applied, 0);
  assert.equal(results.counts.invites, 0);
  assert.equal(results.counts.alerts, 2);
  assert.deepEqual(
    results.exact.map((item) => item.title),
    ["Full-stack Engineer", "Software Development Engineer II - Fullstack"],
  );
  assert.deepEqual(
    results.exact.map((item) => item.city),
    ["Chennai", "Bengaluru"],
  );
  assert.deepEqual(results.exact.map((item) => item.type), ["alert", "alert"]);
  assert.ok(results.related.every((item) => item.match === "related"));
  assert.deepEqual(
    results.related.map((item) => item.title),
    ["Node.js jobs", "Senior React Developer"],
  );
  const summary = mailResultsSummary(results);
  assert.equal(summary, "2 full-stack alerts this month — 0 applied, 0 invites, 2 alerts (+ 2 related Node/React).");
  assert.doesNotMatch(summary, /You applied|Job @|\.\.\.|•|Node\.js|Full-stack Engineer/);
  assert.equal(results.exact[0]?.platform, "Naukri");
  assert.ok(results.exact[0]?.gmailUrl?.includes("m0"));
});

test("hi and what can you do stay text, not a mail search", () => {
  assert.equal(daakiyaIntent("hi").kind, "chat");
  assert.equal(daakiyaIntent("what can you do").kind, "chat");
  assert.equal(daakiyaIntent("what do you do").kind, "chat");
  assert.equal(daakiyaIntent("What will you read in my Gmail?").kind, "chat");
  assert.equal(daakiyaIntent("Will you send emails without asking me?").kind, "chat");
  assert.equal(daakiyaIntent("What can you do for me?").kind, "chat");
});

test("only full stack drops related rows that were not exact", () => {
  const focus = roleFocus("only full stack emails this month");
  assert.equal(focus?.strict, true);
  const node = mailRelevance({ subject: "New Node Js jobs in Bengaluru", from }, focus);
  assert.equal(node, "skip");
  const results = buildMailResults({
    label: "this month",
    topic: "full-stack",
    keywords: focus?.needles,
    rows: [
      {
        id: "exact",
        subject: "Job | Full-stack Engineer in Chennai",
        from,
        relevance: "exact",
        bucket: "alert",
      },
    ],
  });
  assert.equal(results.counts.related, 0);
  assert.equal(results.related.length, 0);
  assert.equal(results.cta, undefined);
});

test("a reply draft picks the named job thread, not a product email", () => {
  const results = buildMailResults({
    label: "the last 90 days",
    companies: ["Minnu"],
    rows: [
      { id: "product", subject: "Your receipt", from: "Minnu <billing@minnu.com>", relevance: "related", bucket: "product" },
      { id: "task", subject: "Task Assignment", from: "Minnu <hr@minnu.com>", relevance: "exact", bucket: "task" },
      { id: "alert", subject: "Minnu hiring", from: "Naukri <alerts@naukri.com>", relevance: "exact", bucket: "alert" },
    ],
  });
  assert.equal(pickDraftThread("minnu", results)?.id, "task");
  const productOnly = buildMailResults({
    label: "the last 90 days",
    companies: ["Minnu"],
    rows: [{ id: "product", subject: "Your receipt", from: "Minnu <billing@minnu.com>", relevance: "related", bucket: "product" }],
  });
  assert.equal(pickDraftThread("minnu", productOnly), null);
});
