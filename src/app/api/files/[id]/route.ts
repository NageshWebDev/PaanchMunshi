import { handle, json } from "@/lib/api";
import { readPrivateFile } from "@/lib/storage";
import { requireUser } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const { id } = await context.params;
    const file = await readPrivateFile(String(user._id), id);
    if (!file) return json({ error: "File not found." }, 404);
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.doc.mime || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${file.doc.filename.replace(/"/g, "")}"`,
      },
    });
  });
}
