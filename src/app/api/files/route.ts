import { handle, json } from "@/lib/api";
import { detectAllowedFile } from "@/lib/file-type";
import { requireUser } from "@/lib/session";
import { storePrivateFile } from "@/lib/storage";

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const form = await request.formData();
    const file = form.get("file");
    const kind = form.get("kind") === "certificate" ? "certificate" : "resume";
    if (!(file instanceof File)) return json({ error: "Choose a file." }, 400);
    if (file.size > MAX_BYTES) return json({ error: "File must be under 8 MB." }, 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = detectAllowedFile(bytes);
    if (!detected) return json({ error: "Upload a PDF, DOCX, PNG, or JPG." }, 400);
    const stored = await storePrivateFile({
      userId: String(user._id),
      filename: file.name || "file",
      mime: detected.mime,
      bytes,
      kind,
    });
    return json({
      id: String(stored._id),
      filename: stored.filename,
      kind: stored.kind,
    });
  });
}
