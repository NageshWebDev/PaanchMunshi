import { handle, json } from "@/lib/api";
import { listOpenStatusProposals } from "@/lib/status-proposals";
import { requireUser } from "@/lib/session";

export async function GET(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const mailId = new URL(request.url).searchParams.get("mailId");
    const proposals = await listOpenStatusProposals(String(user._id));
    if (!mailId) return json({ proposals });
    const matched = proposals.flatMap((task) => {
      if (task.type === "status_proposal_group" && task.payload.items?.length) {
        return task.payload.items
          .filter((item) => item.mailId === mailId)
          .map((item) => ({
            ...task,
            title: item.title || task.title,
            detail: item.detail || task.detail,
            payload: { ...item, items: undefined },
            groupMailId: item.mailId,
          }));
      }
      if (task.payload.mailId === mailId) return [task];
      return [];
    });
    return json({ proposals: matched });
  });
}
