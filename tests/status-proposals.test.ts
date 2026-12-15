import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { isForwardMove } from "../src/lib/plans";
import {
  createStatusProposals,
  decideLedgerMailAction,
  expireStaleStatusProposals,
  findOpenProposalForMail,
  PROPOSAL_TTL_DAYS,
  resolveStatusProposal,
} from "../src/lib/status-proposals";

process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/jobpilot_test";

const mailDate = new Date("2026-04-10T10:00:00.000Z");

test("isForwardMove rejects terminal and downgrade paths", () => {
  assert.equal(isForwardMove("applied", "interview"), true);
  assert.equal(isForwardMove("applied", "rejected"), false);
  assert.equal(isForwardMove("rejected", "interview"), false);
  assert.equal(isForwardMove("interview", "applied"), false);
});

test("rejection on an existing row proposes and leaves status to the caller", () => {
  const decision = decideLedgerMailAction({
    label: "rejection",
    company: "Infosys",
    role: "Backend",
    confidence: 0.95,
    proposedStatus: "rejected",
    mailId: "m-rej-1",
    mailDate,
    openAtCompany: [{ id: "a1", company: "Infosys", role: "Backend", status: "applied" }],
    exactMatch: { id: "a1", company: "Infosys", role: "Backend", status: "applied" },
    createNew: false,
  });
  assert.equal(decision.action, "propose");
  if (decision.action === "propose") {
    assert.match(decision.title, /rejected/i);
    assert.equal(decision.payload.applicationId, "a1");
    assert.equal(decision.payload.mode, "update");
  }
});

test("rejection with no row proposes Add as rejected", () => {
  const decision = decideLedgerMailAction({
    label: "rejection",
    company: "Infosys",
    role: "Backend",
    confidence: 0.9,
    proposedStatus: "rejected",
    mailId: "m-rej-2",
    mailDate,
    openAtCompany: [],
    exactMatch: null,
    createNew: true,
  });
  assert.equal(decision.action, "propose");
  if (decision.action === "propose") {
    assert.equal(decision.title, "Add Infosys · Backend as rejected?");
    assert.equal(decision.payload.mode, "add");
  }
});

test("confidence 0.5 forward move proposes", () => {
  const decision = decideLedgerMailAction({
    label: "interview",
    company: "Infosys",
    role: "Backend",
    confidence: 0.5,
    proposedStatus: "interview",
    mailId: "m-low",
    mailDate,
    openAtCompany: [{ id: "a1", company: "Infosys", role: "Backend", status: "applied" }],
    exactMatch: { id: "a1", company: "Infosys", role: "Backend", status: "applied" },
    createNew: false,
  });
  assert.equal(decision.action, "propose");
});

test("high-confidence forward with one open role-consistent row is automatic", () => {
  const decision = decideLedgerMailAction({
    label: "interview",
    company: "Infosys",
    role: "Backend",
    confidence: 0.9,
    proposedStatus: "interview",
    mailId: "m-auto",
    mailDate,
    openAtCompany: [{ id: "a1", company: "Infosys", role: "Backend", status: "applied" }],
    exactMatch: { id: "a1", company: "Infosys", role: "Backend", status: "applied" },
    createNew: false,
  });
  assert.deepEqual(decision, { action: "auto", applicationId: "a1", status: "interview" });
});

test("two open Infosys rows create a picker proposal", () => {
  const decision = decideLedgerMailAction({
    label: "interview",
    company: "Infosys",
    role: "Backend",
    confidence: 0.9,
    proposedStatus: "interview",
    mailId: "m-pick",
    mailDate,
    openAtCompany: [
      { id: "a1", company: "Infosys", role: "Backend", status: "applied" },
      { id: "a2", company: "Infosys", role: "SDE", status: "applied" },
    ],
    exactMatch: { id: "a1", company: "Infosys", role: "Backend", status: "applied" },
    createNew: false,
  });
  assert.equal(decision.action, "propose");
  if (decision.action === "propose") {
    assert.equal(decision.payload.mode, "pick");
    assert.deepEqual(decision.payload.candidateIds, ["a1", "a2"]);
  }
});

test("interview mail on a rejected row proposes reopen", () => {
  const decision = decideLedgerMailAction({
    label: "interview",
    company: "Infosys",
    role: "Backend",
    confidence: 0.95,
    proposedStatus: "interview",
    mailId: "m-reopen",
    mailDate,
    openAtCompany: [],
    exactMatch: { id: "a1", company: "Infosys", role: "Backend", status: "rejected" },
    createNew: false,
  });
  assert.equal(decision.action, "propose");
  if (decision.action === "propose") {
    assert.equal(decision.payload.mode, "reopen");
    assert.match(decision.title, /Reopen/i);
  }
});

test("old rejection after a newer interview mail is ignored", () => {
  const decision = decideLedgerMailAction({
    label: "rejection",
    company: "Infosys",
    role: "Backend",
    confidence: 0.95,
    proposedStatus: "rejected",
    mailId: "m-old",
    mailDate: new Date("2026-04-01T10:00:00.000Z"),
    openAtCompany: [],
    exactMatch: {
      id: "a1",
      company: "Infosys",
      role: "Backend",
      status: "interview",
      latestMailDate: new Date("2026-04-10T10:00:00.000Z"),
    },
    createNew: false,
  });
  assert.deepEqual(decision, { action: "skip", reason: "stale_mail_date" });
});

test("manual edit today does not block an older valid mail (mail history only)", () => {
  // latestMailDate is null when only user history exists — older mail still applies.
  const decision = decideLedgerMailAction({
    label: "interview",
    company: "Infosys",
    role: "Backend",
    confidence: 0.9,
    proposedStatus: "interview",
    mailId: "m-old-ok",
    mailDate: new Date("2026-03-01T10:00:00.000Z"),
    openAtCompany: [{ id: "a1", company: "Infosys", role: "Backend", status: "applied" }],
    exactMatch: {
      id: "a1",
      company: "Infosys",
      role: "Backend",
      status: "applied",
      latestMailDate: null,
    },
    createNew: false,
  });
  assert.equal(decision.action, "auto");
});

test("proposal helpers: dedupe, flood group, expire, resolve yes/no/stale", async () => {
  const { connectDB } = await import("../src/lib/db");
  const { Application, BotTask, User } = await import("../src/lib/models");
  const { latestMailHistoryDate, setApplicationStatusUser } = await import("../src/lib/applications");
  const { runFollowUps } = await import("../src/lib/tracker");

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => undefined);
  }
  await connectDB();
  const email = `proposals-${Date.now()}@jobpilot.test`;
  const user = await User.create({
    email,
    plan: "free",
    credits: { balance: 50, monthlyAllowance: 50, resetAt: new Date(Date.now() + 86400000) },
  });
  const userId = String(user._id);

  try {
    const app = await Application.create({
      userId: user._id,
      company: "Infosys",
      role: "Backend",
      companyKey: "infosys",
      roleKey: "backend",
      platform: "other",
      status: "applied",
      source: "manual",
      history: [{ at: new Date(), status: "applied", note: "logged", source: "user" }],
    });
    const appId = String(app._id);

    assert.equal(latestMailHistoryDate(app.history as never), null);

    const first = await createStatusProposals(userId, [
      {
        title: "Mark Infosys · Backend as rejected?",
        detail: "hr@infosys.example",
        payload: {
          applicationId: appId,
          company: "Infosys",
          role: "Backend",
          proposedStatus: "rejected",
          fromStatus: "applied",
          mailId: "mail-dup",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "update",
        },
      },
    ]);
    assert.equal(first.created, 1);
    const dup = await createStatusProposals(userId, [
      {
        title: "Mark Infosys · Backend as rejected?",
        detail: "hr@infosys.example",
        payload: {
          applicationId: appId,
          company: "Infosys",
          role: "Backend",
          proposedStatus: "rejected",
          fromStatus: "applied",
          mailId: "mail-dup",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "update",
        },
      },
    ]);
    assert.equal(dup.created, 0);
    assert.ok(await findOpenProposalForMail(userId, "mail-dup"));

    const openBefore = await Application.findById(appId);
    assert.equal(openBefore?.status, "applied");

    const task = await BotTask.findOne({ userId, "payload.mailId": "mail-dup", status: "open" });
    assert.ok(task);

    const no = await resolveStatusProposal({
      userId,
      taskId: String(task!._id),
      decision: "no",
    });
    assert.equal(no.ok, true);
    if (no.ok) assert.equal(no.status, "dismissed");
    const afterNo = await Application.findById(appId);
    assert.equal(afterNo?.status, "applied");

    const again = await createStatusProposals(userId, [
      {
        title: "Mark Infosys · Backend as rejected?",
        detail: "hr@infosys.example",
        payload: {
          applicationId: appId,
          company: "Infosys",
          role: "Backend",
          proposedStatus: "rejected",
          fromStatus: "applied",
          mailId: "mail-yes",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "update",
        },
      },
    ]);
    const yesTask = await BotTask.findById(again.taskIds[0]);
    const yes = await resolveStatusProposal({
      userId,
      taskId: String(yesTask!._id),
      decision: "yes",
      applicationId: appId,
    });
    assert.equal(yes.ok, true);
    if (yes.ok) assert.equal(yes.status, "done");
    const afterYes = await Application.findById(appId);
    assert.equal(afterYes?.status, "rejected");
    const hist = afterYes?.history as Array<{ mailId?: string; source?: string }>;
    assert.ok(hist.some((entry) => entry.mailId === "mail-yes" && entry.source === "mail"));

    // Add-as-rejected yes creates a row; no creates nothing.
    const add = await createStatusProposals(userId, [
      {
        title: "Add Contoso · SDE as rejected?",
        detail: "noreply@contoso.example",
        payload: {
          company: "Contoso",
          role: "SDE",
          proposedStatus: "rejected",
          mailId: "mail-add",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "add",
        },
      },
    ]);
    const addTask = await BotTask.findById(add.taskIds[0]);
    await resolveStatusProposal({ userId, taskId: String(addTask!._id), decision: "no" });
    assert.equal(await Application.countDocuments({ userId, companyKey: "contoso" }), 0);

    const add2 = await createStatusProposals(userId, [
      {
        title: "Add Contoso · SDE as rejected?",
        detail: "noreply@contoso.example",
        payload: {
          company: "Contoso",
          role: "SDE",
          proposedStatus: "rejected",
          mailId: "mail-add-2",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "add",
        },
      },
    ]);
    await resolveStatusProposal({ userId, taskId: add2.taskIds[0], decision: "yes" });
    assert.equal(await Application.countDocuments({ userId, companyKey: "contoso", status: "rejected" }), 1);

    // Picker: yes with chosen id applies to that row only.
    const second = await Application.create({
      userId: user._id,
      company: "Infosys",
      role: "SDE",
      companyKey: "infosys",
      roleKey: "sde",
      platform: "other",
      status: "applied",
      source: "manual",
      history: [{ at: new Date(), status: "applied", note: "logged", source: "user" }],
    });
    // Reset first app to applied for picker test
    await Application.updateOne({ _id: appId }, { status: "applied" });
    const pick = await createStatusProposals(userId, [
      {
        title: "Which Infosys row is this interview for?",
        detail: "",
        payload: {
          candidateIds: [appId, String(second._id)],
          company: "Infosys",
          role: "Backend",
          proposedStatus: "interview",
          fromStatus: "applied",
          mailId: "mail-pick",
          mailDate: mailDate.toISOString(),
          label: "interview",
          confidence: 0.9,
          mode: "pick",
        },
      },
    ]);
    await resolveStatusProposal({
      userId,
      taskId: pick.taskIds[0],
      decision: "yes",
      applicationId: String(second._id),
    });
    assert.equal((await Application.findById(second._id))?.status, "interview");
    assert.equal((await Application.findById(appId))?.status, "applied");

    // Stale proposal: row changed since.
    await Application.updateOne({ _id: appId }, { status: "applied" });
    const staleProp = await createStatusProposals(userId, [
      {
        title: "Mark Infosys · Backend as rejected?",
        detail: "",
        payload: {
          applicationId: appId,
          company: "Infosys",
          role: "Backend",
          proposedStatus: "rejected",
          fromStatus: "applied",
          mailId: "mail-stale",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "update",
        },
      },
    ]);
    await setApplicationStatusUser({ userId, applicationId: appId, status: "interview" });
    const stale = await resolveStatusProposal({
      userId,
      taskId: staleProp.taskIds[0],
      decision: "yes",
      applicationId: appId,
    });
    assert.equal(stale.ok, true);
    if (stale.ok) {
      assert.equal(stale.status, "dismissed");
      assert.match(stale.message || "", /changed since/i);
    }
    assert.equal((await Application.findById(appId))?.status, "interview");

    // Manual PATCH from rejected to interview works.
    await setApplicationStatusUser({ userId, applicationId: appId, status: "rejected" });
    await setApplicationStatusUser({ userId, applicationId: appId, status: "interview" });
    assert.equal((await Application.findById(appId))?.status, "interview");
    const userHist = ((await Application.findById(appId))?.history ?? []) as Array<{ source?: string }>;
    assert.ok(userHist.some((entry) => entry.source === "user"));

    // Flood collapse
    const flood = await createStatusProposals(
      userId,
      [1, 2, 3, 4, 5].map((n) => ({
        title: `Change ${n}?`,
        detail: "",
        payload: {
          company: "Acme",
          role: `Role ${n}`,
          proposedStatus: "rejected" as const,
          mailId: `flood-${n}`,
          mailDate: mailDate.toISOString(),
          label: "rejection" as const,
          confidence: 0.9,
          mode: "add" as const,
        },
      })),
    );
    assert.equal(flood.grouped, true);
    assert.equal(flood.created, 1);
    const group = await BotTask.findById(flood.taskIds[0]);
    assert.equal(group?.type, "status_proposal_group");
    assert.match(group?.title || "", /5 possible changes/);

    // Expire after 30 days
    const old = await BotTask.create({
      userId,
      bot: "tracker",
      type: "status_proposal",
      title: "Old",
      payload: { mailId: "old-mail", company: "X", role: "Y", proposedStatus: "rejected", mode: "add" },
      status: "open",
      createdAt: new Date(Date.now() - (PROPOSAL_TTL_DAYS + 1) * 86400000),
    });
    // force createdAt
    await BotTask.collection.updateOne(
      { _id: old._id },
      { $set: { createdAt: new Date(Date.now() - (PROPOSAL_TTL_DAYS + 1) * 86400000) } },
    );
    const expired = await expireStaleStatusProposals(userId);
    assert.ok(expired >= 1);
    assert.equal((await BotTask.findById(old._id))?.status, "dismissed");

    // runFollowUps skips rows with an open proposal
    await Application.updateOne(
      { _id: appId },
      { status: "applied", updatedAt: new Date(Date.now() - 20 * 86400000) },
    );
    await createStatusProposals(userId, [
      {
        title: "Mark Infosys · Backend as rejected?",
        detail: "",
        payload: {
          applicationId: appId,
          company: "Infosys",
          role: "Backend",
          proposedStatus: "rejected",
          fromStatus: "applied",
          mailId: "mail-follow",
          mailDate: mailDate.toISOString(),
          label: "rejection",
          confidence: 0.9,
          mode: "update",
        },
      },
    ]);
    const follow = await runFollowUps(userId);
    const followForApp = await BotTask.findOne({
      userId,
      type: "follow_up",
      applicationId: appId,
      status: "open",
    });
    assert.equal(followForApp, null);
    assert.ok(follow.scanned >= 0);
  } finally {
    await BotTask.deleteMany({ userId: user._id });
    await Application.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    await mongoose.disconnect();
  }
});
