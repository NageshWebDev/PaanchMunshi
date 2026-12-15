import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDaakiyaTurn,
  composeDaakiyaReply,
  daakiyaDrafts,
  daakiyaIntent,
  isFeeRequest,
  looksLikeScanClaim,
  replyNeedsRewrite,
  sameReply,
} from "../src/lib/daakiya-chat";
import { clipAtWord, fromMatchesDomains, jobLine, jobMailQuery, keepsJobMail, mailRelevance, mailSearchSummary, platformsInText, roleAtCompany, roleFocus } from "../src/lib/mail-query";
import { crewIntro } from "../src/lib/crew";
import { PROMPTS } from "../src/lib/prompts";

const STOCK = "I'm the mail munshi — I can check job emails or draft a reply.";
const SCAN = /no new job emails|scanned \d/i;

test("hi, what do you do, and favorite color are different chat cues", () => {
  assert.deepEqual(daakiyaIntent("hi"), { kind: "chat", cue: { kind: "greeting" } });
  assert.deepEqual(daakiyaIntent("how are you"), { kind: "chat", cue: { kind: "greeting" } });
  assert.deepEqual(daakiyaIntent("what do you do?"), { kind: "chat", cue: { kind: "role" } });
  assert.deepEqual(daakiyaIntent("what you do ?"), { kind: "chat", cue: { kind: "role" } });
  assert.deepEqual(daakiyaIntent("what is your role?"), { kind: "chat", cue: { kind: "role" } });
  assert.deepEqual(daakiyaIntent("which gmail account you have access to?"), { kind: "chat", cue: { kind: "access" } });
  assert.deepEqual(daakiyaIntent("what more?"), { kind: "chat", cue: { kind: "role" } });
  assert.deepEqual(daakiyaIntent("what more can you do ?"), { kind: "chat", cue: { kind: "role" } });
  assert.deepEqual(daakiyaIntent("what's your favorite color"), { kind: "chat", cue: { kind: "play" } });
  assert.deepEqual(daakiyaIntent("tailor my resume"), { kind: "chat", cue: { kind: "handoff", who: "darzi" } });
  assert.deepEqual(daakiyaIntent("apply on naukri"), { kind: "chat", cue: { kind: "handoff", who: "harkara" } });
  assert.deepEqual(daakiyaIntent("show my tracker"), { kind: "chat", cue: { kind: "handoff", who: "munim" } });
  assert.equal(daakiyaIntent("Do you have access to my Gmail?").kind, "chat");
  assert.equal(daakiyaIntent("hi, check my mail").kind, "check");
  assert.equal(daakiyaIntent("Check Gmail for job mail").kind, "check");
  assert.equal(daakiyaIntent("What did the last check find?").kind, "last");
  assert.equal(daakiyaIntent("show my Naukri emails").kind, "check");
  assert.equal(daakiyaIntent("show my LinkedIn emails").kind, "check");
});

test("thanks is a short ack, not another hello", () => {
  for (const ask of ["thanks", "thanks for your help", "thx", "appreciate it", "great", "nice one", "helpful", "good job"]) {
    const intent = daakiyaIntent(ask);
    assert.equal(intent.kind, "chat");
    if (intent.kind === "chat") assert.equal(intent.cue.kind, "ack");
    const reply = composeDaakiyaReply({
      text: ask,
      cue: { kind: "ack" },
      gmailConnected: true,
      previousReply: "3 LinkedIn emails this week.",
    });
    assert.match(reply, /Anytime\.|Happy to help\.|Glad that helped\./);
    assert.doesNotMatch(reply, /^(hi|hello|hey)\b|good to see you|want me to check/i);
  }
  assert.deepEqual(daakiyaIntent("hi"), { kind: "chat", cue: { kind: "greeting" } });
  assert.equal(daakiyaIntent("thanks, check my naukri mail").kind, "check");
  assert.equal(composeDaakiyaReply({ text: "thanks", cue: { kind: "ack" }, gmailConnected: true, previousReply: "" }), "Anytime.");
});

test("bye is a short ack, and tickets or recipes still refuse", () => {
  for (const ask of ["bye", "goodbye", "good night", "take care", "see you", "cya", "later"]) {
    const intent = daakiyaIntent(ask);
    assert.equal(intent.kind, "chat");
    if (intent.kind === "chat") assert.equal(intent.cue.kind, "ack");
    const reply = composeDaakiyaReply({ text: ask, cue: { kind: "ack" }, gmailConnected: true, previousReply: "" });
    assert.match(reply, /^Bye — ask anytime about job mail\.$/);
    assert.doesNotMatch(reply, /don't cover|hello|want me to check/i);
  }
  assert.deepEqual(daakiyaIntent("hi"), { kind: "chat", cue: { kind: "greeting" } });
  const tickets = daakiyaIntent("can you check my mail for air tickets?");
  assert.equal(tickets.kind, "chat");
  if (tickets.kind === "chat") assert.equal(tickets.cue.kind, "offdesk");
  const recipe = daakiyaIntent("find me a pasta recipe");
  assert.equal(recipe.kind, "chat");
  if (recipe.kind === "chat") assert.equal(recipe.cue.kind, "chat");
  const refused = composeDaakiyaReply({ text: "find me a pasta recipe", cue: { kind: "chat" }, gmailConnected: true, previousReply: "" });
  assert.match(refused, /don't cover|beyond mail|stay with job mail/i);
});

test("air and movie ticket mail asks refuse instead of a job check", () => {
  for (const ask of [
    "can you check my mail for air tickets?",
    "I booked a movie ticket, can you find it in my mail?",
    "can you book a ticket for me?",
  ]) {
    const intent = daakiyaIntent(ask);
    assert.equal(intent.kind, "chat");
    if (intent.kind === "chat") assert.equal(intent.cue.kind, "offdesk");
  }
  assert.equal(daakiyaIntent("check gmail").kind, "check");
  assert.equal(daakiyaIntent("Any mail from UST").kind, "check");
  assert.equal(daakiyaIntent("show my Naukri emails").kind, "check");
  assert.equal(daakiyaIntent("what i got this mail?").kind, "detail");
  const reply = composeDaakiyaReply({
    text: "can you check my mail for air tickets?",
    cue: { kind: "offdesk" },
    gmailConnected: true,
    previousReply: "",
  });
  assert.match(reply, /job mail/i);
  assert.doesNotMatch(reply, /last check|scanned|no job mail/i);
});

test("board mail stays a search, with the date and sender the user named", () => {
  const now = new Date(2026, 9, 25, 12, 0, 0);
  const naukri = daakiyaIntent("Naukri emails last 2 days", now);
  assert.equal(naukri.kind, "check");
  if (naukri.kind === "check") {
    assert.deepEqual(naukri.window?.domains, ["naukri.com"]);
    assert.equal(naukri.window?.label, "the last 2 days");
    assert.equal(naukri.window?.after.getDate(), 23);
  }
  const linkedin = daakiyaIntent("LinkedIn emails this week", now);
  assert.equal(linkedin.kind, "check");
  if (linkedin.kind === "check") assert.deepEqual(linkedin.window?.domains, ["linkedin.com"]);
  const month = daakiyaIntent("Instahyre emails this month", now);
  assert.equal(month.kind, "check");
  if (month.kind === "check") {
    assert.deepEqual(month.window?.domains, ["instahyre.com"]);
    assert.equal(month.window?.after.getMonth(), 9);
    assert.equal(month.window?.after.getDate(), 1);
  }
  assert.equal(daakiyaIntent("hi").kind, "chat");
  const fortnight = daakiyaIntent("any mail for last 2 week?", now);
  assert.equal(fortnight.kind, "check");
  if (fortnight.kind === "check") {
    assert.equal(fortnight.window?.label, "the last 2 weeks");
    assert.equal(fortnight.window?.after.getDate(), 11);
  }
  const openMail = daakiyaIntent("any mail?", now);
  assert.equal(openMail.kind, "check");
  if (openMail.kind === "check") assert.equal(openMail.window?.label, "the last 7 days");
  const fresh = daakiyaIntent("what's new since last check");
  assert.equal(fresh.kind, "check");
  if (fresh.kind === "check") assert.equal(fresh.window, null);
  const yes = daakiyaIntent("yes, please", now, "Hi. Good to see you. Want me to check new job emails?");
  assert.equal(yes.kind, "check");
  if (yes.kind === "check") assert.equal(yes.window?.label, "the last 7 days");
  assert.equal(daakiyaIntent("yes please").kind, "chat");
  assert.equal(daakiyaIntent("go ahead").kind, "chat");
  assert.equal(daakiyaIntent("apply on naukri").kind, "chat");
  const typo = daakiyaIntent("naukari only this month", now);
  assert.equal(typo.kind, "check");
  if (typo.kind === "check") {
    assert.deepEqual(typo.window?.domains, ["naukri.com"]);
    assert.equal(typo.window?.platform, "Naukri");
    assert.equal(typo.window?.label, "this month");
  }
  assert.deepEqual(platformsInText("linkdin emails"), { label: "LinkedIn", domains: ["linkedin.com"] });
  assert.deepEqual(platformsInText("instahire this week")?.domains, ["instahyre.com"]);
  const spaced = daakiyaIntent("Any mail from linked in this week?", now);
  assert.equal(spaced.kind, "check");
  if (spaced.kind === "check") {
    assert.deepEqual(spaced.window?.domains, ["linkedin.com"]);
    assert.equal(spaced.window?.platform, "LinkedIn");
    assert.equal(spaced.window?.label, "the last 7 days");
    assert.equal(spaced.window?.companies, undefined);
  }
  assert.deepEqual(platformsInText("linked in")?.domains, ["linkedin.com"]);
  assert.deepEqual(platformsInText("naukari")?.domains, ["naukri.com"]);
  const query = jobMailQuery({ after: now, domains: ["naukri.com"], locked: true });
  assert.match(query, /from:naukri\.com/);
  assert.match(query, /after:\d+/);
  assert.doesNotMatch(query, /from:linkedin\.com|glassdoor|medium|interview OR/);
  assert.throws(() => jobMailQuery({ after: now, locked: true }));
  assert.equal(fromMatchesDomains("Glassdoor Jobs <news@glassdoor.com>", ["naukri.com"]), false);
  assert.equal(fromMatchesDomains("Medium Daily <noreply@medium.com>", ["naukri.com"]), false);
  assert.equal(fromMatchesDomains("LinkedIn <jobs-noreply@linkedin.com>", ["naukri.com"]), false);
  assert.equal(fromMatchesDomains("Naukri <info@naukri.com>", ["naukri.com"]), true);
  assert.equal(fromMatchesDomains("Naukri <alerts@mail.naukri.com>", ["naukri.com"]), true);
  assert.equal(mailSearchSummary({ count: 0, label: "the last 2 days" }), "No job mail in the last 2 days.");
  assert.equal(mailSearchSummary({ count: 0, label: "this month", platform: "Naukri" }), "No Naukri mail this month.");
  const summary = mailSearchSummary({
    count: 12,
    label: "this month",
    platform: "Naukri",
    applied: 4,
    invites: 5,
    alerts: 3,
    lines: ["SDE @ PhonePe", "React @ Razorpay"],
  });
  assert.match(summary, /^12 Naukri emails this month\. 4 applied, 5 invites, and 3 alerts\.$/);
  assert.doesNotMatch(summary, /SDE @ PhonePe|•/);
  assert.doesNotMatch(summary, /Glassdoor|Medium|newsletter/);
  assert.doesNotMatch(summary, SCAN);
  const clipped = clipAtWord("Senior Platform Engineer at A Very Long Company Name That Keeps Going", 36);
  assert.ok(clipped.endsWith("…"));
  assert.ok("Senior Platform Engineer at A Very Long Company Name That Keeps Going".startsWith(clipped.slice(0, -1)));
  assert.equal(clipped.slice(0, -1).trimEnd(), clipped.slice(0, -1));
  assert.deepEqual(roleAtCompany("Your application for Senior Engineer at PhonePe was viewed"), {
    role: "Senior Engineer",
    company: "PhonePe",
    place: null,
  });
  const chennai = roleAtCompany("Job at Full-stack Engineer in Chennai");
  assert.deepEqual(chennai, { role: "Full-stack Engineer", company: null, place: "Chennai" });
  assert.equal(chennai ? jobLine(chennai) : "", "Full-stack Engineer, Chennai");
  const sde = roleAtCompany("Job at Software Development Engineer in Bangalore");
  assert.equal(sde?.role, "Software Development Engineer");
  assert.equal(sde ? jobLine(sde) : "", "Software Development Engineer, Bangalore");
  assert.doesNotMatch(sde ? jobLine(sde) : "", /^Job @|…|\.\.\./);
  assert.equal(
    mailSearchSummary({ count: 5, label: "this month", topic: "full-stack", applied: 1, invites: 0, alerts: 4 }),
    "5 full-stack emails this month — 1 applied, 0 invites, 4 alerts.",
  );
  assert.equal(jobLine(roleAtCompany("✉️ Job | Full-stack Engineer in Chennai")!), "Full-stack Engineer, Chennai");
  assert.equal(
    jobLine(roleAtCompany("✉️ Job | Software Development Engineer II - Fullstack in Bengaluru")!),
    "Software Development Engineer II - Fullstack, Bengaluru",
  );
  assert.equal(
    jobLine(roleAtCompany("New Node Js jobs in Bengaluru / Bangalore matching your search - Salary up to Rs 13LPA")!),
    "Node.js jobs, Bengaluru / Bangalore",
  );
  assert.equal(
    jobLine(roleAtCompany("New Senior React Developer jobs in Bengaluru / Bangalore matching your search - Salary up to Rs 30.0LPA")!),
    "Senior React Developer, Bengaluru / Bangalore",
  );
  assert.doesNotMatch(jobLine(roleAtCompany("✉️ Job | Full-stack Engineer in Chennai")!), /^Job\b/);
  const stack = daakiyaIntent("Any job mail related to full stack developer this month?", now);
  assert.equal(stack.kind, "check");
  if (stack.kind === "check") {
    assert.equal(stack.window?.topic, "full-stack");
    assert.equal(stack.window?.label, "this month");
    assert.ok(stack.window?.terms?.includes("full stack"));
    assert.ok(stack.window?.terms?.includes("mern"));
  }
  const bare = daakiyaIntent("full stack developer this month", now);
  assert.equal(bare.kind, "check");
  if (bare.kind === "check") assert.equal(bare.window?.topic, "full-stack");
  const naukriStack = daakiyaIntent("naukari full stack emails this month", now);
  assert.equal(naukriStack.kind, "check");
  if (naukriStack.kind === "check") {
    assert.deepEqual(naukriStack.window?.domains, ["naukri.com"]);
    assert.equal(naukriStack.window?.topic, "full-stack");
  }
  const only = roleFocus("only full stack emails this month");
  assert.equal(only?.strict, true);
  assert.deepEqual(only?.related, []);
  const focus = roleFocus("full stack developer");
  assert.ok(focus);
  assert.ok(focus?.related.includes("mern"));
  assert.ok(focus?.related.includes("node"));
  const queryWithRole = jobMailQuery({ after: now, domains: ["naukri.com"], locked: true, terms: [...(focus?.needles ?? []), ...(focus?.related ?? [])], quiet: true });
  assert.match(queryWithRole, /from:naukri\.com/);
  assert.match(queryWithRole, /"full stack"/);
  assert.match(queryWithRole, /-from:medium\.com/);
  assert.doesNotMatch(queryWithRole, /from:linkedin\.com|interview OR/);
  assert.equal(
    keepsJobMail({ subject: "Deepika K Nair recently posted", from: "LinkedIn <jobs@linkedin.com>" }, focus),
    false,
  );
  assert.equal(
    keepsJobMail({ subject: "Richard Branson, Founder, is popular in your network", from: "LinkedIn <jobs@linkedin.com>" }, focus),
    false,
  );
  assert.equal(
    keepsJobMail(
      { subject: "25 PostgreSQL Tricks Every Backend Engineer Should Know | Anurag Goel in Stackademic", from: "Medium <noreply@medium.com>" },
      focus,
    ),
    false,
  );
  assert.equal(
    mailRelevance({ subject: "Your application for Full Stack Developer at UST was viewed", from: "Naukri <info@naukri.com>" }, focus),
    "exact",
  );
  assert.equal(
    mailRelevance({ subject: "Job alert: MERN stack role at 7-Eleven", from: "Naukri <info@naukri.com>" }, focus),
    "related",
  );
  assert.equal(
    mailRelevance({ subject: "New Node Js jobs in Bengaluru / Bangalore matching your search", from: "Naukri <info@naukri.com>" }, focus),
    "related",
  );
  assert.equal(
    mailRelevance({ subject: "New Senior React Developer jobs in Bengaluru", from: "Naukri <info@naukri.com>" }, focus),
    "related",
  );
  assert.equal(
    mailRelevance({ subject: "You applied for 32 jobs on 13 Oct", from: "Naukri <info@naukri.com>", snippet: "You applied for 32 jobs" }, focus),
    "skip",
  );
  assert.equal(
    mailRelevance(
      { subject: "You applied for 32 jobs on 13 Oct", from: "Naukri <info@naukri.com>", snippet: "Full Stack Developer at UST" },
      focus,
    ),
    "exact",
  );
  assert.equal(
    mailRelevance({ subject: "New Node Js jobs in Bengaluru", from: "Naukri <info@naukri.com>" }, only),
    "skip",
  );
  assert.equal(
    keepsJobMail({ subject: "Your application for Full Stack Developer at UST was viewed", from: "Naukri <info@naukri.com>" }, focus),
    true,
  );
  assert.equal(
    keepsJobMail({ subject: "Job alert: MERN stack role at 7-Eleven", from: "Naukri <info@naukri.com>" }, focus),
    true,
  );
  assert.equal(
    keepsJobMail({ subject: "You applied for 32 jobs on 13 Oct", from: "Naukri <info@naukri.com>" }, focus),
    false,
  );
  const topicSummary = mailSearchSummary({
    count: 3,
    label: "this month",
    topic: "full-stack",
    applied: 0,
    invites: 0,
    alerts: 3,
    related: 2,
    relatedLabel: "Node/React",
    lines: ["Full Stack Developer @ UST"],
  });
  assert.equal(topicSummary, "3 full-stack alerts this month — 0 applied, 0 invites, 3 alerts (+ 2 related Node/React).");
  assert.doesNotMatch(topicSummary, /Full Stack Developer|Medium|recently posted|\.\.\.|•/);
  assert.equal(
    mailSearchSummary({ count: 0, label: "this month", topic: "full-stack", related: 2, relatedLabel: "Node/React" }),
    "No full-stack mail this month. Show related Node/React alerts?",
  );
  assert.equal(
    mailSearchSummary({ count: 0, label: "this month", topic: "full-stack" }),
    "No full-stack mail this month. Show all job mail this month?",
  );
});

test("the three cues ask the model for different turns and no scan", () => {
  const greeting = buildDaakiyaTurn({
    text: "hi",
    cue: { kind: "greeting" },
    gmailConnected: true,
    previousReply: "",
  });
  const role = buildDaakiyaTurn({
    text: "what do you do",
    cue: { kind: "role" },
    gmailConnected: true,
    previousReply: "Hello, want me to look at job mail?",
  });
  const play = buildDaakiyaTurn({
    text: "what's your favorite color",
    cue: { kind: "play" },
    gmailConnected: false,
    previousReply: STOCK,
  });
  assert.notEqual(greeting, role);
  assert.notEqual(role, play);
  assert.match(greeting, /cue: greeting/);
  assert.match(role, /cue: role/);
  assert.match(role, /draftCredits: 2/);
  assert.match(play, /cue: play/);
  assert.match(play, /gmailConnected: no/);
  for (const turn of [greeting, role, play]) {
    assert.match(turn, /scanRan: no/);
    assert.doesNotMatch(turn, /no new job emails/i);
  }
  assert.match(PROMPTS.daakiya, /scanRan is no/);
  assert.doesNotMatch(PROMPTS.daakiya, /I'm the mail munshi/);
});

test("a repeated line or a made-up scan is sent back to the model", () => {
  const previous = "Hi, good to see you. Want me to check new job emails?";
  assert.equal(sameReply(previous, "  hi, good to see you. Want me to check new job emails? "), true);
  assert.ok(replyNeedsRewrite(previous, previous, { kind: "greeting" }, true));
  assert.ok(looksLikeScanClaim("No new job emails. Scanned 12."));
  assert.ok(replyNeedsRewrite("No new job emails. Scanned 4.", "", { kind: "greeting" }, true));
  assert.ok(replyNeedsRewrite(STOCK, "", { kind: "play" }, true));
  assert.equal(replyNeedsRewrite("Hey, I'm around. Shall I look at job mail?", previous, { kind: "greeting" }, true), null);
  assert.match(replyNeedsRewrite("Not yet.", "", { kind: "access" }, true) ?? "", /connected/i);
  assert.match(replyNeedsRewrite("Yes, Gmail is connected.", "", { kind: "access" }, false) ?? "", /not connected/i);
  assert.match(replyNeedsRewrite("I keep an eye on things.", "", { kind: "role" }, true) ?? "", /job mail/i);
  assert.match(replyNeedsRewrite("Resumes are not my desk.", "", { kind: "handoff", who: "darzi" }, true) ?? "", /darzi/i);
});

test("local replies differ for hi, what you do, and favorite color", () => {
  const hi = composeDaakiyaReply({ text: "Hi", cue: { kind: "greeting" }, gmailConnected: true, previousReply: "" });
  const role = composeDaakiyaReply({
    text: "what does you do ?",
    cue: { kind: "role" },
    gmailConnected: true,
    previousReply: STOCK,
  });
  const color = composeDaakiyaReply({
    text: "what's your favorite color",
    cue: { kind: "play" },
    gmailConnected: true,
    previousReply: STOCK,
  });
  assert.notEqual(hi, role);
  assert.notEqual(role, color);
  assert.notEqual(hi, color);
  for (const line of [hi, role, color]) {
    assert.doesNotMatch(line, /I'm the mail munshi/);
    assert.doesNotMatch(line, SCAN);
  }
  assert.doesNotMatch(role, /credits/i);
  assert.match(role, /Send/);
  assert.match(color, /stamp-red|cream|envelope/i);
  const again = composeDaakiyaReply({ text: "Hi", cue: { kind: "greeting" }, gmailConnected: true, previousReply: hi });
  assert.notEqual(again, hi);
  assert.match(composeDaakiyaReply({ text: "Do you have access to my Gmail?", cue: { kind: "access" }, gmailConnected: false, previousReply: "" }), /^Not yet\.|^No\b/);
  const named = composeDaakiyaReply({
    text: "which gmail account you have access to?",
    cue: { kind: "access" },
    gmailConnected: true,
    gmailEmail: "ada@example.com",
    previousReply: "Yes. Gmail is connected, so I can read job mail and draft replies. You click Send.",
  });
  assert.match(named, /ada@example.com/);
  const both = composeDaakiyaReply({
    text: "which gmail?",
    cue: { kind: "access" },
    gmailConnected: true,
    gmailEmail: "nagesh.singh.tomer.29@gmail.com",
    gmailAccounts: ["nagesh.singh.tomer.29@gmail.com", "nst321888@gmail.com"],
    previousReply: "",
  });
  assert.match(both, /nagesh\.singh\.tomer\.29@gmail\.com/);
  assert.match(both, /nst321888@gmail\.com/);
  assert.match(both, /session reads|read nagesh/i);
  const who = composeDaakiyaReply({ text: "who are you", cue: { kind: "role" }, gmailConnected: true, previousReply: "" });
  assert.match(who, /mail/);
  assert.match(who, /Send/);
  assert.doesNotMatch(who, /only Naukri/i);
  assert.equal(
    replyNeedsRewrite("Yes. Gmail is connected.", "", { kind: "access" }, true, "ada@example.com"),
    "Name this exact account: ada@example.com. Do not invent a different address.",
  );
});

test("draft status stays tied to the real queue", () => {
  assert.deepEqual(daakiyaIntent("Show drafts waiting for me"), { kind: "draft_list" });
  assert.deepEqual(daakiyaIntent("show my drafts"), { kind: "draft_list" });
  assert.equal(daakiyaDrafts(0, false), "No drafts are waiting.");
  assert.match(daakiyaDrafts(1, true), /You click Send/);
  assert.match(daakiyaDrafts(1, true), /2 credits/);
  assert.doesNotMatch(daakiyaDrafts(1, false), /credits/);
});

test("drafting a reply composes, and a bare HR ask only clarifies", () => {
  const minnu = daakiyaIntent("can you draft a reply mail for minnu, asking about interview status?");
  assert.equal(minnu.kind, "draft_compose");
  if (minnu.kind === "draft_compose") {
    assert.equal(minnu.target, "minnu");
    assert.equal(minnu.topic, "interview status");
  }
  const hr = daakiyaIntent("draft a mail for a HR");
  assert.equal(hr.kind, "draft_compose");
  if (hr.kind === "draft_compose") assert.equal(hr.target, null);
  const bare = daakiyaIntent("draft a reply");
  assert.equal(bare.kind, "draft_compose");
  if (bare.kind === "draft_compose") assert.equal(bare.target, null);
  const sendToo = daakiyaIntent("draft and send a reply mail for minnu");
  assert.equal(sendToo.kind, "draft_compose");
  if (sendToo.kind === "draft_compose") {
    assert.equal(sendToo.target, "minnu");
    assert.equal(sendToo.send, true);
  }
  assert.equal(daakiyaIntent("send it").kind, "draft_send");
  assert.equal(daakiyaIntent("please send the mail").kind, "draft_send");
  assert.equal(daakiyaIntent("go ahead").kind, "chat");
  assert.equal(daakiyaIntent("ok").kind, "chat");
  assert.equal(isFeeRequest("Pay ₹2,500 registration fee for confirmed role"), true);
  assert.equal(isFeeRequest("Please share your Aadhaar, PAN, bank statement, and phone number"), false);
  const bye = daakiyaIntent("bye");
  assert.equal(bye.kind, "chat");
  if (bye.kind === "chat") assert.equal(bye.cue.kind, "ack");
  const thanks = daakiyaIntent("thanks");
  assert.equal(thanks.kind, "chat");
  if (thanks.kind === "chat") assert.equal(thanks.cue.kind, "ack");
});

test("faq questions explain before a gmail scan", () => {
  function answer(text: string) {
    const intent = daakiyaIntent(text);
    assert.equal(intent.kind, "chat", text);
    if (intent.kind !== "chat") return "";
    assert.equal(intent.cue.kind, "explain", text);
    return composeDaakiyaReply({ text, cue: { kind: "explain" }, gmailConnected: true, previousReply: "" });
  }

  const read = answer("What will you read in my Gmail?");
  assert.match(read, /job mail/i);
  assert.match(read, /\/job-sites/);
  assert.doesNotMatch(read, /settings/i);
  assert.doesNotMatch(read, /credits/i);
  assert.doesNotMatch(read, /don't cover|do not cover/i);

  const send = answer("Will you send emails without asking me?");
  assert.match(send, /click Send/);
  assert.doesNotMatch(send, /credits/i);
  assert.doesNotMatch(send, /settings/i);

  const help = answer("What can you do for me?");
  assert.match(help, /draft/i);
  assert.match(help, /Naukri/i);
  assert.match(help, /company, role or date/i);
  assert.match(help, /click Send/);
  assert.doesNotMatch(help, /credits/i);
  assert.doesNotMatch(help, /don't cover|do not cover/i);
  assert.doesNotMatch(help, /Darzi|Harkara|Munim|other desks|other work|leave them in Gmail/i);
  const intro = crewIntro("mail", "What can you do for me?");
  assert.ok(intro);
  assert.notEqual(help, intro);

  const credits = answer("How much does a check cost in credits?");
  assert.match(credits, /1 credit/);
  assert.match(credits, /2 credits/);
  assert.match(credits, /free/i);

  const sites = answer("How do you find job mail?");
  assert.match(sites, /\/job-sites/);
  assert.doesNotMatch(sites, /settings/i);

  for (const text of [
    "Can I disconnect Gmail?",
    "Do you store my emails?",
    "Do you delete Gmail?",
    "Do you reply to recruiters?",
    "Can you label rejections?",
    "Ping me when they reply",
    "What happens after I connect Gmail?",
    "How long does the first check take?",
    "How do I set up?",
    "What happens after a check?",
    "Can I edit the draft?",
    "Ignore Naukri mail",
  ]) {
    const line = answer(text);
    assert.doesNotMatch(line, /don't cover|do not cover/i, text);
  }

  assert.match(answer("Can I disconnect Gmail?"), /Settings/);
  assert.match(answer("Ignore Naukri mail"), /\/job-sites/);
  assert.doesNotMatch(answer("Ignore Naukri mail"), /settings/i);
  assert.equal(daakiyaIntent("Check Gmail for job mail").kind, "check");
  assert.equal(daakiyaIntent("show my Naukri emails").kind, "check");
});
