import assert from "node:assert/strict";
import test from "node:test";
import { daakiyaIntent } from "../src/lib/daakiya-chat";
import { buildMailResults, mailResultsSummary } from "../src/lib/mail-results";
import { companiesInText, companyMailKind, companyMailQuery, mailBucket, matchesCompany } from "../src/lib/mail-query";

const ASK = "Any mail from UST / Vercel / Aprameya Resources?";

test("company ask is a real search, not the last check", () => {
  const intent = daakiyaIntent(ASK);
  assert.equal(intent.kind, "check");
  if (intent.kind !== "check" || !intent.window) throw new Error("missing window");
  assert.equal(intent.window.label, "the last 90 days");
  assert.deepEqual(
    intent.window.companies?.map((company) => company.domain ?? company.name),
    ["ust.com", "vercel.com", "Aprameya Resources"],
  );
  assert.equal(daakiyaIntent("what did the last check find").kind, "last");
  const plain = daakiyaIntent("check gmail");
  assert.equal(plain.kind, "check");
  if (plain.kind === "check") assert.equal(plain.window?.label, "the last 7 days");
  const since = daakiyaIntent("what's new since last check");
  assert.equal(since.kind, "check");
  if (since.kind === "check") assert.equal(since.window, null);
});

test("company query uses known domains or the company name", () => {
  const companies = companiesInText(ASK);
  assert.ok(companies);
  const query = companyMailQuery({ after: new Date("2026-07-27T00:00:00Z"), companies: companies! });
  assert.match(query, /from:ust\.com/);
  assert.match(query, /from:vercel\.com/);
  assert.match(query, /"Aprameya Resources"/);
  assert.doesNotMatch(query, /naukri\.com|since the last check/);
});

test("product mail is not counted as job alerts", () => {
  const companies = companiesInText("Any email from Vercel")!;
  assert.equal(companyMailKind({ subject: "Sign in to Vercel", snippet: "Your magic link" }), "product");
  assert.equal(companyMailKind({ subject: "Invitation to interview at Aprameya Resources" }), "job");
  assert.equal(companyMailKind({ subject: "You applied at UST", snippet: "your application" }), "job");
  assert.equal(
    matchesCompany({ subject: "Hello", snippet: "", from: "Vercel <notify@vercel.com>" }, companies),
    true,
  );
  const results = buildMailResults({
    label: "the last 90 days",
    companies: ["Vercel"],
    rows: [
      {
        id: "p1",
        subject: "Sign in to Vercel",
        from: "Vercel <notify@vercel.com>",
        date: "2026-10-01T00:00:00.000Z",
        relevance: "related",
        bucket: "product",
      },
      {
        id: "p2",
        subject: "Your deployment is ready",
        from: "Vercel <notify@vercel.com>",
        relevance: "related",
        bucket: "product",
      },
    ],
  });
  assert.equal(results.counts.exact, 0);
  assert.equal(results.counts.alerts, 0);
  assert.equal(results.counts.product, 2);
  assert.equal(results.related.length, 2);
  assert.equal(mailResultsSummary(results), "2 product emails.");
  assert.doesNotMatch(mailResultsSummary(results), /Vercel|Any email/);
});

test("empty company search names the company and the range", () => {
  const results = buildMailResults({
    label: "the last 90 days",
    companies: ["UST", "Vercel", "Aprameya Resources"],
    rows: [],
  });
  assert.equal(results.emptyHint, "No mail from UST, Vercel, Aprameya Resources in the last 90 days.");
  assert.equal(results.cta, "Show a wider range?");
  assert.doesNotMatch(mailResultsSummary(results), /last check/);
});

test("auto-reply and task assignment stay off Applied and Job alert", () => {
  assert.equal(mailBucket("Automatic reply: Task Assignment", "I am away from the office"), "auto_reply");
  assert.equal(mailBucket("Auto: out of office"), "auto_reply");
  assert.equal(mailBucket("Task Assignment", "Please finish this", "auto-replied"), "auto_reply");
  assert.equal(mailBucket("Task Assignment", "Complete this task assignment"), "task");
  assert.equal(mailBucket("Coding test", "Here is the take-home"), "task");
  assert.equal(mailBucket("Task Assignment", "Thanks for applying. Application received."), "applied");
  assert.equal(mailBucket("You applied to Software Engineer"), "applied");
  assert.equal(mailBucket("Interview invitation"), "invite");
  assert.equal(mailBucket("Job alert: Engineer in Bengaluru"), "alert");

  const results = buildMailResults({
    label: "the last 90 days",
    companies: ["Minnu"],
    rows: [
      {
        id: "auto",
        subject: "Automatic reply: Task Assignment",
        from: "Minnu <minnu@acme.com>",
        date: "2026-10-20T00:00:00.000Z",
        relevance: "exact",
        bucket: "auto_reply",
      },
      {
        id: "task",
        subject: "Task Assignment",
        from: "HR <hr@acme.com>",
        date: "2026-10-19T00:00:00.000Z",
        relevance: "exact",
        bucket: "task",
      },
    ],
  });
  assert.equal(results.exact.find((item) => item.id === "auto")?.type, "auto_reply");
  assert.equal(results.exact.find((item) => item.id === "task")?.type, "task");
  assert.equal(results.exact.find((item) => item.id === "auto")?.from, "Minnu");
  assert.equal(results.exact.find((item) => item.id === "task")?.from, "HR");
  assert.equal(results.counts.applied, 0);
  assert.equal(results.counts.alerts, 0);
  assert.equal(results.counts.tasks, 1);
  assert.equal(results.counts.autoReplies, 1);
  const summary = mailResultsSummary(results);
  assert.equal(summary, "1 task and 1 auto-reply.");
  assert.doesNotMatch(summary, /Minnu|Any mail|Task Assignment/);
});
