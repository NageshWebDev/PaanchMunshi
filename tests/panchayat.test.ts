import assert from "node:assert/strict";
import test from "node:test";
import { PANCHAYAT_LIMIT, panchayatDetail, panchayatHref, panchayatMessage, toPanchayatItem } from "../src/lib/panchayat";

test("panchayat messages name the munshi who finished the work", () => {
  assert.equal(panchayatMessage("draft.created", "mail", { subject: "Re: Hello" }), "Daakiya drafted a reply — Hello");
  assert.equal(panchayatMessage("resume.tailored", "resume", {}), "Darzi tailored a resume");
  assert.equal(panchayatMessage("application.filled", "apply", {}), "Harkara filled an application");
  assert.equal(
    panchayatMessage("application.filled", "apply", { role: "Engineer", company: "Northwind" }),
    "Harkara applied to Engineer @ Northwind",
  );
  assert.equal(
    panchayatMessage("followup.logged", "tracker", { company: "Acme", role: "Engineer" }),
    "Munim logged a follow-up — Acme · Engineer",
  );
  assert.equal(panchayatMessage("application.logged", "tracker", { company: "Acme" }), "Munim logged an application — Acme");
  assert.equal(panchayatMessage("chatter", "mail", {}), "");
  assert.equal(panchayatMessage("setup.done", "mail", { step: "gmail" }), "Daakiya connected Gmail");
  assert.equal(panchayatMessage("setup.done", "resume", { step: "resume" }), "Darzi saved your resume");
  assert.equal(panchayatMessage("setup.done", "resume", { step: "review" }), "Darzi reviewed your hunt profile");
  assert.equal(
    panchayatDetail("setup.done", { step: "gmail" }),
    "Your inbox is connected. Daakiya can read mail and draft replies. Nothing is sent until you click.",
  );
  assert.equal(
    panchayatDetail("draft.created", { subject: "Re: Hello" }),
    "A reply to Hello is waiting for you to approve. Nothing is sent until you click.",
  );
});

test("panchayat links open the bot thread or the tracker row", () => {
  assert.equal(panchayatHref("draft.created", "mail", null), "/desk?bot=mail");
  assert.equal(panchayatHref("resume.tailored", "resume", null), "/desk?bot=resume");
  assert.equal(panchayatHref("application.filled", "apply", null), "/desk?bot=apply");
  assert.equal(panchayatHref("application.logged", "tracker", "abc"), "/desk/tracker#app-abc");
  assert.equal(panchayatHref("followup.logged", "tracker", "abc"), "/desk/tracker#app-abc");
  assert.equal(panchayatHref("setup.done", "mail", null, { step: "gmail" }), "/desk?bot=mail");
  assert.equal(panchayatHref("setup.done", "resume", null, { step: "resume" }), "/desk/profile");
  assert.ok(PANCHAYAT_LIMIT >= 20 && PANCHAYAT_LIMIT <= 50);
});

test("panchayat items stay read-only records", () => {
  const item = toPanchayatItem({
    id: "1",
    type: "draft.created",
    sourceBot: "mail",
    payload: {},
    createdAt: "2026-10-24T11:00:00.000Z",
  });
  assert.deepEqual(item, {
    id: "1",
    botId: "mail",
    message: "Daakiya drafted a reply",
    detail: "The reply is waiting for you to approve. Nothing is sent until you click.",
    at: "2026-10-24T11:00:00.000Z",
    href: "/desk?bot=mail",
  });
  assert.equal(
    toPanchayatItem({ id: "2", type: "unknown", sourceBot: "mail", createdAt: new Date() }),
    null,
  );
});
