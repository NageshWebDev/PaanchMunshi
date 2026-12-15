import type { ProfileData } from "@/lib/schemas";
import { emptyProfile, profileSchema } from "@/lib/schemas";
import { Profile } from "@/lib/models";
import { huntProfileReady, logSetupStep } from "@/lib/setup-log";

type CertificateRow = {
  name?: string | null;
  issuer?: string | null;
  date?: string | null;
  fileId?: { toString(): string } | string | null;
};

export async function getOrCreateProfile(userId: string) {
  const existing = await Profile.findOne({ userId });
  if (existing) return existing;
  return Profile.create({ userId, ...emptyProfile() });
}

export function serializeProfile(doc: {
  personal?: ProfileData["personal"];
  experience?: ProfileData["experience"];
  skills?: string[];
  projects?: ProfileData["projects"];
  certificates?: CertificateRow[];
  education?: ProfileData["education"];
  screening?: ProfileData["screening"];
  resumeFileId?: { toString(): string } | null;
} | null) {
  if (!doc) return { ...emptyProfile(), resumeFileId: null as string | null };
  const parsed = profileSchema.parse({
    personal: doc.personal ?? {},
    experience: doc.experience ?? [],
    skills: doc.skills ?? [],
    projects: doc.projects ?? [],
    certificates: (doc.certificates ?? []).map((item) => ({
      name: item.name ?? "",
      issuer: item.issuer ?? "",
      date: item.date ?? "",
      fileId: item.fileId ? String(item.fileId) : "",
    })),
    education: doc.education ?? [],
    screening: doc.screening ?? {},
  });
  return {
    ...parsed,
    resumeFileId: doc.resumeFileId ? String(doc.resumeFileId) : null,
  };
}

export async function saveProfile(userId: string, input: ProfileData, resumeFileId?: string) {
  const parsed = profileSchema.parse(input);
  const before = await Profile.findOne({ userId }).select("resumeFileId personal experience").lean<{
    resumeFileId?: unknown;
    personal?: { fullName?: string | null; email?: string | null } | null;
    experience?: { company?: string | null; title?: string | null }[] | null;
  } | null>();
  const update: Record<string, unknown> = { ...parsed };
  if (resumeFileId) update.resumeFileId = resumeFileId;
  const doc = await Profile.findOneAndUpdate(
    { userId },
    { $set: update, $setOnInsert: { userId } },
    { upsert: true, new: true },
  );
  if (resumeFileId && !before?.resumeFileId) await logSetupStep(userId, "resume");
  if (!huntProfileReady(before) && huntProfileReady(doc)) await logSetupStep(userId, "review");
  return serializeProfile(doc);
}
