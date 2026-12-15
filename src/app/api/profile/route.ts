import { handle, json } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { getOrCreateProfile, saveProfile, serializeProfile } from "@/lib/profile";
import { profileSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { z } from "zod";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    await connectDB();
    const profile = await getOrCreateProfile(String(user._id));
    return json({ profile: serializeProfile(profile) });
  });
}

const putSchema = z.object({
  profile: profileSchema,
  resumeFileId: z.string().optional(),
});

export async function PUT(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const body = putSchema.parse(await request.json());
    const profile = await saveProfile(String(user._id), body.profile, body.resumeFileId);
    return json({ profile });
  });
}
