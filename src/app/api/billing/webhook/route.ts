import { z } from "zod";
import { handle, json } from "@/lib/api";
import { verifyBillingSignature } from "@/lib/billing";
import { applyPlan } from "@/lib/credits";

const eventSchema = z.object({
  userId: z.string().min(1),
  plan: z.enum(["free", "pro", "premium"]),
});

// TODO: replace this stub with the payment provider's signed event format.
export async function POST(request: Request) {
  return handle(async () => {
    const raw = await request.text();
    if (!verifyBillingSignature(raw, request.headers.get("x-billing-signature"))) {
      return json({ error: "Invalid signature." }, 401);
    }
    const event = eventSchema.parse(JSON.parse(raw));
    await applyPlan(event.userId, event.plan);
    return json({ ok: true });
  });
}
