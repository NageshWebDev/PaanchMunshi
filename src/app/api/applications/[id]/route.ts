import { serializeApplication, setApplicationStatusUser } from "@/lib/applications";
import { handle, json } from "@/lib/api";
import { Application } from "@/lib/models";
import { applicationPatchSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const { id } = await context.params;
    const body = applicationPatchSchema.parse(await request.json());
    const doc = await Application.findOne({ _id: id, userId: user._id });
    if (!doc) return json({ error: "Application not found." }, 404);
    if (body.status) {
      // Manual override: any status (including leaving rejected), bypasses nextStatus, source "user".
      const updated = await setApplicationStatusUser({
        userId: String(user._id),
        applicationId: id,
        status: body.status,
        note: "Status updated",
      });
      if (!updated) return json({ error: "Application not found." }, 404);
      if (body.notes !== undefined) updated.notes = body.notes;
      if (body.link !== undefined) updated.link = body.link;
      await updated.save();
      return json({ application: serializeApplication(updated) });
    }
    if (body.notes !== undefined) doc.notes = body.notes;
    if (body.link !== undefined) doc.link = body.link;
    await doc.save();
    return json({ application: serializeApplication(doc) });
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const { id } = await context.params;
    const result = await Application.deleteOne({ _id: id, userId: user._id });
    if (!result.deletedCount) return json({ error: "Application not found." }, 404);
    return json({ ok: true });
  });
}
