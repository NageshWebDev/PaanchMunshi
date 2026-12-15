import assert from "node:assert/strict";
import test from "node:test";
import { applyProseFormat, daakiyaIntent, proseFormat } from "../src/lib/daakiya-chat";
import { turnCost } from "../src/lib/credit-gate";
import { companyMailQuery, companiesInText, platformsInText, watchDomains } from "../src/lib/mail-query";
import { pickMailCard, type MailResults } from "../src/lib/mail-results";
import { settingsSchema } from "../src/lib/schemas";

const results: MailResults = {
  kind: "mail_results",
  query: { label: "UST, Vercel", timeframe: "the last 90 days", companies: ["UST", "Vercel"] },
  counts: { exact: 2, related: 0, applied: 1, invites: 1, alerts: 0 },
  exact: [
    { id: "ust-1", title: "Application viewed", company: "UST", type: "applied", match: "exact" },
    { id: "ver-1", title: "Sign in to Vercel", company: "Vercel", type: "product", match: "exact" },
  ],
  related: [],
};

test("a follow-up opens the named card and does not replay the last check", () => {
  assert.equal(daakiyaIntent("what i got this mail?").kind, "detail");
  assert.equal(daakiyaIntent("the UST one").kind, "detail");
  assert.equal(daakiyaIntent("what did the last check find").kind, "last");
  assert.equal(pickMailCard("the UST one", results)?.id, "ust-1");
  assert.equal(pickMailCard("what i got this mail?", results)?.id, "ust-1");
  assert.equal(turnCost("mail", "what i got this mail?"), 1);
  assert.equal(turnCost("mail", "who are you"), 0);
});

test("a thread follow-up opens the latest card, not the last check", () => {
  const ask = "can you tell me the final response from thread?";
  const minnu: MailResults = {
    ...results,
    query: { label: "Minnu", companies: ["Minnu"] },
    counts: { exact: 1, related: 0, applied: 0, invites: 0, alerts: 1 },
    exact: [{ id: "minnu-1", title: "Software Testing", company: "Minnu", type: "alert", match: "exact" }],
  };
  assert.equal(daakiyaIntent(ask).kind, "detail");
  assert.equal(daakiyaIntent("what did they say").kind, "detail");
  assert.equal(daakiyaIntent("response from her").kind, "detail");
  assert.equal(daakiyaIntent("what's in that mail").kind, "detail");
  assert.equal(daakiyaIntent("open that thread").kind, "detail");
  assert.equal(daakiyaIntent("summarize this mail").kind, "detail");
  assert.equal(daakiyaIntent("what i got this mail?").kind, "detail");
  assert.equal(daakiyaIntent("what did the last check find").kind, "last");
  assert.equal(pickMailCard(ask, minnu)?.id, "minnu-1");
  assert.equal(pickMailCard("the Minnu thread", minnu)?.id, "minnu-1");
  assert.equal(turnCost("mail", ask), 1);
});

test("bullet points and short stay off the Gmail query", () => {
  const ask = "Any mail from UST in bullet points";
  assert.equal(daakiyaIntent(ask).kind, "check");
  assert.equal(proseFormat(ask), "bullets");
  const companies = companiesInText(ask);
  assert.ok(companies);
  const query = companyMailQuery({ after: new Date("2026-07-27T00:00:00Z"), companies: companies! });
  assert.match(query, /from:ust\.com/);
  assert.doesNotMatch(query, /bullet/);
  assert.equal(applyProseFormat("First sentence. Second sentence.", "short"), "First sentence.");
  assert.equal(applyProseFormat("First sentence. Second sentence.", "bullets"), "• First sentence.\n• Second sentence.");
});

test("watch toggles default on and a named board overrides", () => {
  const all = watchDomains(undefined);
  assert.ok(all.includes("naukri.com"));
  assert.ok(all.includes("indeed.com"));
  assert.ok(all.includes("greenhouse.io"));
  const withoutIndeed = watchDomains({ indeed: false });
  assert.equal(withoutIndeed.includes("indeed.com"), false);
  assert.ok(withoutIndeed.includes("greenhouse.io"));
  const withCustom = watchDomains({ indeed: false }, [{ domain: "https://www.careers.acme.com/jobs" }]);
  assert.equal(withCustom.includes("indeed.com"), false);
  assert.ok(withCustom.includes("careers.acme.com"));
  assert.ok(withCustom.includes("greenhouse.io"));
  assert.deepEqual(platformsInText("only naukri this month")?.domains, ["naukri.com"]);
  const parsed = settingsSchema.parse({ watchBoards: { indeed: false } });
  assert.equal(parsed.watchBoards?.indeed, false);
  assert.throws(() => settingsSchema.parse({ plan: "pro", watchBoards: { naukri: true } }));
});
