import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/session";
import { runFollowUps, runWeeklySummary } from "@/lib/tracker";

export async function POST() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const followUps = await runFollowUps(String(user._id));
    return json(followUps);
  });
}

export async function PUT() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const summary = await runWeeklySummary(String(user._id));
    return json(summary);
  });
}
