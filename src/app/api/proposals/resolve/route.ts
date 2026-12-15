import { z } from "zod";
import { handle, json } from "@/lib/api";
import { resolveStatusProposal } from "@/lib/status-proposals";
import { requireUser } from "@/lib/session";

const bodySchema = z.object({
  taskId: z.string().min(1),
  decision: z.enum(["yes", "no"]),
  applicationId: z.string().min(1).optional(),
  mailId: z.string().min(1).optional(),
});

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = bodySchema.parse(await request.json());
    const result = await resolveStatusProposal({
      userId: String(user._id),
      taskId: body.taskId,
      decision: body.decision,
      applicationId: body.applicationId,
      mailId: body.mailId,
    });
    if (!result.ok) return json({ error: result.error }, result.statusCode);
    return json(result);
  });
}
