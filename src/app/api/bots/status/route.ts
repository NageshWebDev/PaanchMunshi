import { loadBotBoard } from "@/lib/bot-status";
import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const bots = await loadBotBoard(user);
    return json({ bots });
  });
}
