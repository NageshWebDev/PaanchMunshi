import { handle, json } from "@/lib/api";
import { detectAllowedFile } from "@/lib/file-type";
import { consumeRateLimit } from "@/lib/rate-limit";
import { parseResumeFile } from "@/lib/resume-bot";
import { requireUser } from "@/lib/session";

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Choose a PDF resume." }, 400);
    if (file.size > MAX_BYTES) return json({ error: "PDF must be under 8 MB." }, 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    if (detectAllowedFile(bytes)?.kind !== "pdf") return json({ error: "Upload a PDF." }, 400);
    await consumeRateLimit(String(user._id), "resume-parse");
    const parsed = await parseResumeFile(String(user._id), file.name || "resume.pdf", bytes);
    return json(parsed);
  });
}
