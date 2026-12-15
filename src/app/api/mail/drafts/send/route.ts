import { handle, json } from "@/lib/api";
import { sendLatestDraft } from "@/lib/mail-compose";
import { requireUser } from "@/lib/session";

export async function POST() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    return json(await sendLatestDraft(String(user._id)));
  });
}
