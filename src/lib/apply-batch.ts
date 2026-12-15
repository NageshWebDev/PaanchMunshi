import { upsertApplication } from "@/lib/applications";
import {
  afterSiteError,
  APPLY_BATCH_DEFAULT,
  APPLY_LEASE_MS,
  filterJob,
  naukriUrl,
  rulesFromProfile,
  screenProfile,
  shouldRequeue,
  type JobSnapshot,
} from "@/lib/apply-rules";
import { reserveCredits } from "@/lib/credits";
import { connectDB } from "@/lib/db";
import { emitEvent } from "@/lib/events";
import { ApplyBatch, ApplyJob, Profile } from "@/lib/models";
import { APPLY_CREDIT_COST } from "@/lib/plans";
import { getOrCreateProfile, serializeProfile } from "@/lib/profile";

const OPEN = ["queued", "filtering", "applying"] as const;

export type ApplyJobView = {
  id: string;
  url: string;
  company: string;
  role: string;
  state: string;
  reason: string;
  question: string;
  options: string[];
};

export type ApplyBatchView = {
  id: string;
  status: string;
  size: number;
  note: string;
  counts: { applied: number; needsYou: number; skipped: number; blocked: number; active: number; total: number };
  jobs: ApplyJobView[];
};

function viewJob(doc: {
  _id: { toString(): string };
  url: string;
  company?: string | null;
  role?: string | null;
  state: string;
  reason?: string | null;
  question?: string | null;
  options?: string[] | null;
}): ApplyJobView {
  return {
    id: String(doc._id),
    url: doc.url,
    company: doc.company ?? "",
    role: doc.role ?? "",
    state: doc.state,
    reason: doc.reason ?? "",
    question: doc.question ?? "",
    options: doc.options ?? [],
  };
}

async function loadRules(userId: string) {
  const profile = serializeProfile(await getOrCreateProfile(userId));
  return { profile, rules: rulesFromProfile(profile), screen: screenProfile(profile) };
}

export async function startApplyBatch(userId: string, rawUrls: string[]) {
  await connectDB();
  const urls = [...new Set(rawUrls.map(naukriUrl).filter((url): url is string => Boolean(url)))].slice(0, APPLY_BATCH_DEFAULT);
  if (urls.length === 0) throw new Error("Add at least one Naukri job link.");
  const running = await ApplyBatch.findOne({ userId, status: "running" });
  if (running) throw new Error("A batch is already running.");
  const batch = await ApplyBatch.create({ userId, status: "running", size: urls.length });
  const applied = await ApplyJob.find({ userId, state: "applied", url: { $in: urls } }).select("url");
  const done = new Set(applied.map((job) => job.url));
  await ApplyJob.insertMany(
    urls.map((url) => ({
      userId,
      batchId: batch._id,
      url,
      state: done.has(url) ? "skipped" : "queued",
      reason: done.has(url) ? "already applied" : "",
    })),
  );
  await finishBatchIfIdle(String(batch._id));
  try {
    const { getQueue } = await import("@/lib/queue");
    await getQueue().add("apply-batch", { userId, batchId: String(batch._id) }, { removeOnComplete: 20, removeOnFail: 20 });
  } catch {
    // The extension still pulls from Mongo when Redis is down.
  }
  return currentApplyBatch(userId);
}

export async function currentApplyBatch(userId: string): Promise<ApplyBatchView | null> {
  await connectDB();
  const batch = await ApplyBatch.findOne({ userId }).sort({ createdAt: -1 });
  if (!batch) return null;
  const jobs = await ApplyJob.find({ userId, batchId: batch._id }).sort({ createdAt: 1 });
  const counts = {
    applied: jobs.filter((job) => job.state === "applied").length,
    needsYou: jobs.filter((job) => job.state === "needs_you").length,
    skipped: jobs.filter((job) => job.state === "skipped").length,
    blocked: jobs.filter((job) => job.state === "blocked").length,
    active: jobs.filter((job) => OPEN.includes(job.state as (typeof OPEN)[number])).length,
    total: jobs.length,
  };
  return {
    id: String(batch._id),
    status: batch.status,
    size: batch.size,
    note: "Keep your laptop open and Chrome running while Harkara applies.",
    counts,
    jobs: jobs.map(viewJob),
  };
}

async function finishBatchIfIdle(batchId: string) {
  const active = await ApplyJob.countDocuments({ batchId, state: { $in: [...OPEN] } });
  if (active === 0) await ApplyBatch.updateOne({ _id: batchId }, { $set: { status: "done" } });
}

export async function releaseExpiredLeases(userId: string, now = new Date()) {
  await connectDB();
  const held = await ApplyJob.find({ userId, state: { $in: ["filtering", "applying"] } }).select("state leaseUntil");
  const ids = held.filter((job) => shouldRequeue(job.state, job.leaseUntil, now)).map((job) => job._id);
  if (ids.length === 0) return 0;
  await ApplyJob.updateMany({ _id: { $in: ids } }, { $set: { state: "queued", leaseUntil: null } });
  return ids.length;
}

export async function claimApplyJob(userId: string) {
  await releaseExpiredLeases(userId);
  const batch = await ApplyBatch.findOne({ userId, status: "running" }).sort({ createdAt: -1 });
  if (!batch) return { job: null as null, batch: await currentApplyBatch(userId) };
  const job = await ApplyJob.findOneAndUpdate(
    { userId, batchId: batch._id, state: "queued" },
    { $set: { state: "filtering", leaseUntil: new Date(Date.now() + APPLY_LEASE_MS) } },
    { sort: { createdAt: 1 }, new: true },
  );
  if (!job) {
    await finishBatchIfIdle(String(batch._id));
    return { job: null as null, batch: await currentApplyBatch(userId) };
  }
  const { screen } = await loadRules(userId);
  return {
    job: { ...viewJob(job), screen },
    batch: await currentApplyBatch(userId),
  };
}

async function ownJob(userId: string, jobId: string) {
  const job = await ApplyJob.findOne({ _id: jobId, userId });
  if (!job) throw new Error("Job not found");
  return job;
}

async function markApplied(
  userId: string,
  job: { _id: unknown; company: string; role: string; url: string; creditsCharged?: boolean },
  options: { charge: boolean; announce: boolean },
) {
  const company = job.company.trim() || "Unknown company";
  const role = job.role.trim() || "Unknown role";
  const doc = await upsertApplication({
    userId,
    company,
    role,
    platform: "naukri",
    link: job.url,
    dateApplied: new Date(),
    status: "applied",
    note: "Harkara applied after Naukri confirmed Applied.",
    source: "extension",
  });
  let charged = Boolean(job.creditsCharged);
  if (options.charge && !charged) {
    try {
      await reserveCredits(userId, APPLY_CREDIT_COST);
      charged = true;
    } catch {
      charged = false;
    }
  }
  await ApplyJob.updateOne(
    { _id: job._id },
    { $set: { state: "applied", reason: "", question: "", options: [], leaseUntil: null, creditsCharged: charged, company, role } },
  );
  if (!options.announce) return;
  await emitEvent({
    userId,
    type: "application.filled",
    sourceBot: "apply",
    targetBot: "tracker",
    applicationId: String(doc._id),
    payload: { company, role, platform: "naukri" },
  });
}

export async function reportApplyRead(userId: string, jobId: string, snapshot: JobSnapshot, tabId?: number) {
  await connectDB();
  const job = await ownJob(userId, jobId);
  if (job.state === "applied") return { action: "stop" as const };
  const { rules } = await loadRules(userId);
  const company = snapshot.company || job.company;
  const role = snapshot.role || job.role;
  const base = { company, role, tabId: tabId ?? job.tabId, leaseUntil: new Date(Date.now() + APPLY_LEASE_MS) };
  if (snapshot.alreadyApplied || snapshot.confirmed) {
    await markApplied(userId, { ...job.toObject(), company, role }, { charge: false, announce: false });
    await finishBatchIfIdle(String(job.batchId));
    return { action: "stop" as const };
  }
  if (snapshot.loginWall) {
    await job.set({ ...base, state: "blocked", reason: "login", leaseUntil: null }).save();
    await finishBatchIfIdle(String(job.batchId));
    return { action: "stop" as const };
  }
  if (snapshot.captcha || snapshot.otp) {
    await job.set({ ...base, state: "blocked", reason: snapshot.otp ? "otp" : "captcha", leaseUntil: null }).save();
    await finishBatchIfIdle(String(job.batchId));
    return { action: "stop" as const };
  }
  if (snapshot.siteError) {
    const next = afterSiteError(job.retries);
    await job.set({ ...base, state: next.state, reason: next.reason, retries: next.retries, leaseUntil: next.state === "queued" ? null : base.leaseUntil }).save();
    if (next.state !== "queued") await finishBatchIfIdle(String(job.batchId));
    return { action: next.state === "queued" ? ("retry" as const) : ("stop" as const) };
  }
  const decision = filterJob(rules, { ...snapshot, company, role });
  if (!decision.ok) {
    await job.set({ ...base, state: "skipped", reason: decision.reason, leaseUntil: null }).save();
    await finishBatchIfIdle(String(job.batchId));
    return { action: "stop" as const };
  }
  await job.set({ ...base, state: "applying", reason: "" }).save();
  return { action: "apply" as const };
}

export async function reportApplyResult(
  userId: string,
  jobId: string,
  input: { outcome: "applied" | "needs_you" | "blocked" | "skipped" | "site_error"; reason?: string; question?: string; options?: string[]; company?: string; role?: string },
) {
  await connectDB();
  const job = await ownJob(userId, jobId);
  if (job.state === "applied") return { action: "stop" as const };
  const company = input.company?.trim() || job.company;
  const role = input.role?.trim() || job.role;
  if (input.outcome === "applied") {
    await markApplied(userId, { ...job.toObject(), company, role }, { charge: true, announce: true });
  } else if (input.outcome === "needs_you") {
    await job.set({
      state: "needs_you",
      company,
      role,
      question: (input.question || "A question needs your answer.").slice(0, 2000),
      options: (input.options ?? []).slice(0, 12),
      reason: "",
      leaseUntil: null,
    }).save();
  } else if (input.outcome === "site_error") {
    const next = afterSiteError(job.retries);
    await job.set({ state: next.state, reason: next.reason, retries: next.retries, company, role, leaseUntil: null }).save();
  } else if (input.outcome === "skipped") {
    await job.set({ state: "skipped", reason: input.reason || "skipped", company, role, leaseUntil: null }).save();
  } else {
    await job.set({ state: "blocked", reason: input.reason || "blocked", company, role, leaseUntil: null }).save();
  }
  await finishBatchIfIdle(String(job.batchId));
  if (input.outcome === "needs_you") await ApplyBatch.updateOne({ _id: job.batchId }, { $set: { status: "running" } });
  return { action: "stop" as const };
}

export async function answerApplyQuestion(userId: string, jobId: string, answer: string) {
  await connectDB();
  const job = await ownJob(userId, jobId);
  if (job.state !== "needs_you" || !job.question) throw new Error("That question is no longer waiting.");
  const text = answer.trim();
  if (!text) throw new Error("Add an answer.");
  const profile = await Profile.findOne({ userId });
  if (!profile) throw new Error("Hunt profile not found");
  const existing = (profile.screening?.otherAnswers ?? []) as { question?: string; answer?: string }[];
  const others = existing
    .filter((item) => (item.question ?? "").trim().toLowerCase() !== job.question.trim().toLowerCase())
    .map((item) => ({ question: item.question ?? "", answer: item.answer ?? "" }));
  others.push({ question: job.question, answer: text.slice(0, 4000) });
  profile.set("screening.otherAnswers", others.slice(-40));
  await profile.save();
  job.state = "queued";
  job.reason = "";
  job.leaseUntil = undefined;
  await job.save();
  await ApplyBatch.updateOne({ _id: job.batchId }, { $set: { status: "running" } });
  return currentApplyBatch(userId);
}
