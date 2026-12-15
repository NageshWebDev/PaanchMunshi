import { z } from "zod";
import { handle, json } from "@/lib/api";
import { composeAskedDraft } from "@/lib/mail-compose";
import { FeeMailError, createReplyDraft } from "@/lib/mail-draft";
import { FEE_REPLY } from "@/lib/daakiya-chat";
import { MailDraft, User } from "@/lib/models";
import { requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const rows = await MailDraft.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30).lean();
    return json({
      drafts: rows.map((row) => ({
        id: String(row._id),
        to: row.to,
        subject: row.subject,
        body: row.body,
        status: row.status,
        warning: row.warning ?? "",
        createdAt: row.createdAt,
      })),
    });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = z
      .union([z.object({ messageId: z.string().min(1) }).strict(), z.object({ text: z.string().trim().min(1).max(500) }).strict()])
      .parse(await request.json());
    if ("text" in body) {
      const result = await composeAskedDraft(String(user._id), body.text);
      const paid = await User.findById(user._id).select("credits.balance");
      return json({ ...result, credits: paid?.credits.balance });
    }
    const draft = await createReplyDraft(String(user._id), body.messageId).catch((error: unknown) => {
      if (error instanceof FeeMailError) return null;
      throw error;
    });
    if (!draft) return json({ clarify: FEE_REPLY });
    return json({ draft });
  });
}
