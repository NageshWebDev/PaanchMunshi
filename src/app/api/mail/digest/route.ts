import { z } from "zod";
import { handle, json } from "@/lib/api";
import { sendDigestToSelf } from "@/lib/mail-check";
import { requireUser } from "@/lib/session";

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = z.object({ id: z.string().min(1) }).parse(await request.json());
    const digest = await sendDigestToSelf(String(user._id), body.id);
    return json({ digest });
  });
}
