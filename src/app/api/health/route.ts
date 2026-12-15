import { json } from "@/lib/api";
import { connectDB } from "@/lib/db";

export async function GET() {
  if (!process.env.MONGODB_URI) return json({ ok: true });
  try {
    await connectDB();
    return json({ ok: true });
  } catch (error) {
    console.error(error);
    return json({ ok: false }, 503);
  }
}
