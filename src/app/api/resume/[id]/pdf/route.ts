import { handle, json } from "@/lib/api";
import { TailoredResumeDoc } from "@/lib/models";
import { resumePdf } from "@/lib/resume-bot";
import { tailoredSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const { id } = await context.params;
    const doc = await TailoredResumeDoc.findOne({ _id: id, userId: user._id });
    if (!doc) return json({ error: "Resume not found." }, 404);
    const result = tailoredSchema.parse(doc.result);
    const pdf = await resumePdf(result);
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="jobpilot-resume.pdf"',
      },
    });
  });
}
