import { z } from "zod";
import { currentApplyBatch, startApplyBatch } from "@/lib/apply-batch";
import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    return json({ batch: await currentApplyBatch(String(user._id)) });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = z.object({ urls: z.array(z.string().max(2000)).max(20) }).parse(await request.json());
    try {
      const batch = await startApplyBatch(String(user._id), body.urls);
      return json({ batch });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.startsWith("Add at least") || message.startsWith("A batch")) return json({ error: message }, 400);
      throw error;
    }
  });
}
