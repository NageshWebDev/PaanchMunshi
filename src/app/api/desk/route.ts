import { serializeApplication } from "@/lib/applications";
import { handle, json } from "@/lib/api";
import { Application, BotEvent, BotTask, Digest, Usage } from "@/lib/models";
import { PANCHAYAT_LIMIT, toPanchayatItem } from "@/lib/panchayat";
import { publicUser, requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const [applications, tasks, events, digest, tried] = await Promise.all([
      Application.find({ userId: user._id }).sort({ updatedAt: -1 }).limit(200),
      BotTask.find({ userId: user._id, status: "open" }).sort({ createdAt: -1 }).limit(12).lean(),
      BotEvent.find({ userId: user._id }).sort({ createdAt: -1 }).limit(PANCHAYAT_LIMIT).lean(),
      Digest.findOne({ userId: user._id }).sort({ createdAt: -1 }).lean(),
      Usage.exists({ userId: user._id, task: { $in: ["email_draft", "resume_tailor"] }, ok: true }),
    ]);
    return json({
      user: publicUser(user),
      applications: applications.map(serializeApplication),
      tasks: tasks.map((task) => ({
        id: String(task._id),
        bot: task.bot,
        title: task.title,
        detail: task.detail ?? "",
      })),
      events: events.slice(0, 8).map((event) => ({
        id: String(event._id),
        type: event.type,
        sourceBot: event.sourceBot,
        targetBot: event.targetBot,
        createdAt: event.createdAt,
      })),
      panchayat: events
        .map((event) =>
          toPanchayatItem({
            id: String(event._id),
            type: event.type,
            sourceBot: event.sourceBot,
            applicationId: event.applicationId ? String(event.applicationId) : null,
            payload: event.payload,
            createdAt: event.createdAt,
          }),
        )
        .filter((item) => item !== null),
      digest: digest
        ? { summary: digest.summary, kind: digest.kind, createdAt: digest.createdAt }
        : null,
      triedAction: Boolean(tried),
    });
  });
}
