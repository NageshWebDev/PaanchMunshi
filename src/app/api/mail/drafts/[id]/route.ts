import { z } from "zod";
import { handle, json } from "@/lib/api";
import { approveDraft, discardDraft } from "@/lib/mail-draft";
import { requireUser } from "@/lib/session";

const actionSchema = z.object({
  action: z.enum(["send", "discard"]),
  body: z.string().max(8000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const { id } = await context.params;
    const body = actionSchema.parse(await request.json());
    const result =
      body.action === "send"
        ? await approveDraft(String(user._id), id, body.body)
        : await discardDraft(String(user._id), id);
    return json({ draft: result });
  });
}
