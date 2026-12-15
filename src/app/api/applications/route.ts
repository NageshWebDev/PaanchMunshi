import { serializeApplication, upsertApplication } from "@/lib/applications";
import { handle, json } from "@/lib/api";
import { emitEvent } from "@/lib/events";
import { Application } from "@/lib/models";
import { applicationInputSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const rows = await Application.find({ userId: user._id }).sort({ updatedAt: -1 }).limit(200);
    return json({ applications: rows.map(serializeApplication) });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = applicationInputSchema.parse(await request.json());
    const applied = body.dateApplied ? new Date(body.dateApplied) : new Date();
    const doc = await upsertApplication({
      userId: String(user._id),
      company: body.company,
      role: body.role,
      platform: body.platform,
      link: body.link,
      dateApplied: Number.isNaN(applied.getTime()) ? new Date() : applied,
      status: body.status,
      note: body.notes,
      source: "manual",
    });
    await emitEvent({
      userId: String(user._id),
      type: "application.logged",
      sourceBot: "tracker",
      targetBot: "tracker",
      applicationId: String(doc._id),
      payload: { company: body.company, role: body.role },
    });
    return json({ application: serializeApplication(doc) });
  });
}
