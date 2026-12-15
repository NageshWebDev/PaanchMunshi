import { emitEvent } from "@/lib/events";
import { Application, BotTask, Digest, User } from "@/lib/models";
import { CreditsExhaustedError } from "@/lib/credits";
import { runStructured } from "@/lib/llm";
import { PROMPTS } from "@/lib/prompts";
import { FOLLOW_UP_AFTER_DAYS } from "@/lib/plans";
import { weeklySummarySchema } from "@/lib/schemas";
import { weekKey } from "@/lib/schedule";

export async function runFollowUps(userId: string) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - FOLLOW_UP_AFTER_DAYS);
  const stale = await Application.find({
    userId,
    status: { $in: ["applied", "recruiter_outreach"] },
    updatedAt: { $lte: cutoff },
  }).limit(30);

  const openProposalAppIds = new Set<string>();
  const openProposals = await BotTask.find({
    userId,
    type: { $in: ["status_proposal", "status_proposal_group"] },
    status: "open",
  })
    .select("applicationId payload")
    .lean();
  for (const task of openProposals) {
    if (task.applicationId) openProposalAppIds.add(String(task.applicationId));
    const payload = task.payload as {
      applicationId?: string;
      candidateIds?: string[];
      items?: Array<{ applicationId?: string; candidateIds?: string[] }>;
    };
    if (payload?.applicationId) openProposalAppIds.add(String(payload.applicationId));
    for (const id of payload?.candidateIds ?? []) openProposalAppIds.add(String(id));
    for (const item of payload?.items ?? []) {
      if (item.applicationId) openProposalAppIds.add(String(item.applicationId));
      for (const id of item.candidateIds ?? []) openProposalAppIds.add(String(id));
    }
  }

  let created = 0;
  for (const application of stale) {
    if (openProposalAppIds.has(String(application._id))) continue;
    const existing = await BotTask.findOne({
      userId,
      bot: "tracker",
      type: "follow_up",
      status: "open",
      applicationId: application._id,
    });
    if (existing) continue;
    await BotTask.create({
      userId,
      bot: "tracker",
      type: "follow_up",
      title: `Follow up: ${application.role} at ${application.company}`,
      detail: `No tracker update for ${FOLLOW_UP_AFTER_DAYS} days.`,
      applicationId: application._id,
      dueAt: new Date(),
    });
    await emitEvent({
      userId,
      type: "followup.logged",
      sourceBot: "tracker",
      applicationId: String(application._id),
      payload: { company: application.company, role: application.role },
    });
    created += 1;
  }
  return { scanned: stale.length, created };
}

export async function runWeeklySummary(userId: string) {
  const periodKey = weekKey();
  const existing = await Digest.findOne({ userId, kind: "weekly", periodKey });
  if (existing) {
    return {
      id: String(existing._id),
      summary: existing.summary,
      items: existing.items,
      reused: true,
    };
  }

  const since = new Date();
  since.setDate(since.getDate() - 7);
  const applications = await Application.find({ userId, updatedAt: { $gte: since } })
    .sort({ updatedAt: -1 })
    .limit(40)
    .lean();
  const open = await BotTask.find({ userId, status: "open" }).limit(20).lean();
  const payload = {
    applications: applications.map((item) => ({
      company: item.company,
      role: item.role,
      status: item.status,
      platform: item.platform,
      updatedAt: item.updatedAt,
    })),
    openTasks: open.map((task) => ({ bot: task.bot, title: task.title, type: task.type })),
  };

  try {
    const summary = await runStructured({
      userId,
      task: "weekly_summary",
      schema: weeklySummarySchema,
      system: PROMPTS.weekly,
      prompt: JSON.stringify(payload),
      maxOutputTokens: 900,
    });
    const text = [summary.headline, ...summary.bullets.map((bullet) => `• ${bullet}`)].join("\n");
    const digest = await Digest.create({
      userId,
      kind: "weekly",
      periodKey,
      summary: text,
      items: summary.followUps.map((item) => ({ followUp: item })),
    });
    return { id: String(digest._id), summary: text, items: summary.followUps, reused: false };
  } catch (error) {
    if (!(error instanceof CreditsExhaustedError)) throw error;
    const user = await User.findById(userId);
    const text = `${user?.plan ?? "free"} plan is out of credits, so this week is a count only: ${applications.length} tracker updates and ${open.length} open tasks.`;
    const digest = await Digest.create({
      userId,
      kind: "weekly",
      periodKey,
      summary: text,
      items: [],
    });
    return { id: String(digest._id), summary: text, items: [], reused: false, upgrade: true };
  }
}
