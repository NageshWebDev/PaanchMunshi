import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/session";

export async function DELETE() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    user.extensionTokenHash = "";
    user.set("extensionTokenExpiresAt", null);
    await user.save();
    return json({ ok: true });
  });
}
