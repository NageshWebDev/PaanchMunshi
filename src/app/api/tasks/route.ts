import { z } from "zod";
import { handle, json } from "@/lib/api";
import { BotEvent, BotTask } from "@/lib/models";
import { requireUser } from "@/lib/session";

export async function GET(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const bot = new URL(request.url).searchParams.get("bot");
    const query: { userId: typeof user._id; bot?: string } = { userId: user._id };
    if (bot) query.bot = bot;
    const [tasks, events] = await Promise.all([
      BotTask.find(query).sort({ createdAt: -1 }).limit(40).lean(),
      BotEvent.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30).lean(),
    ]);
    return json({
      tasks: tasks.map((task) => ({
        id: String(task._id),
        bot: task.bot,
        type: task.type,
        title: task.title,
        detail: task.detail ?? "",
        status: task.status,
        dueAt: task.dueAt ?? null,
        applicationId: task.applicationId ? String(task.applicationId) : "",
      })),
      events: events.map((event) => ({
        id: String(event._id),
        type: event.type,
        sourceBot: event.sourceBot,
        targetBot: event.targetBot,
        payload: event.payload,
        createdAt: event.createdAt,
      })),
    });
  });
}

export async function PATCH(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = z
      .object({
        id: z.string(),
        status: z.enum(["open", "done", "dismissed"]),
      })
      .parse(await request.json());
    const task = await BotTask.findOneAndUpdate(
      { _id: body.id, userId: user._id },
      { status: body.status },
      { new: true },
    );
    if (!task) return json({ error: "Task not found." }, 404);
    return json({ id: String(task._id), status: task.status });
  });
}
