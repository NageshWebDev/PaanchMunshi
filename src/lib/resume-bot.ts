import { readFile } from "fs/promises";
import path from "path";
import fontkit from "@pdf-lib/fontkit";
import { extractText, getDocumentProxy } from "unpdf";
import { PDFDocument, rgb } from "pdf-lib";
import { emitEvent } from "@/lib/events";
import { runStructured } from "@/lib/llm";
import { TailoredResumeDoc } from "@/lib/models";
import { getOrCreateProfile, saveProfile, serializeProfile } from "@/lib/profile";
import { PROMPTS } from "@/lib/prompts";
import { auditTailoredResume } from "@/lib/resume-audit";
import { profileSchema, tailoredSchema, type TailoredResume } from "@/lib/schemas";
import { deletePrivateFile, storePrivateFile } from "@/lib/storage";

export async function parseResumeFile(userId: string, filename: string, bytes: Buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const extracted = await extractText(pdf, { mergePages: true });
  const text = Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text;
  if (!text.trim()) throw new Error("No text found in that PDF.");

  const stored = await storePrivateFile({
    userId,
    filename,
    mime: "application/pdf",
    bytes,
    kind: "resume",
  });

  try {
    const parsed = await runStructured({
      userId,
      task: "resume_parse",
      schema: profileSchema,
      system: PROMPTS.parse,
      prompt: text.slice(0, 20_000),
      maxOutputTokens: 4000,
    });
    return { fileId: String(stored._id), profile: parsed };
  } catch (error) {
    await deletePrivateFile(String(stored._id)).catch((cleanupError) => {
      console.error("Could not delete the resume upload", cleanupError);
    });
    throw error;
  }
}

export async function tailorResume(userId: string, jobDescription: string) {
  const description = jobDescription.trim();
  if (description.length < 40) {
    throw new Error("Paste a fuller job description (at least a few sentences).");
  }
  const profile = serializeProfile(await getOrCreateProfile(userId));
  const tailored = await runStructured({
    userId,
    task: "resume_tailor",
    schema: tailoredSchema,
    system: PROMPTS.tailor,
    profile,
    prompt: `JOB DESCRIPTION\n${description.slice(0, 12_000)}`,
    maxOutputTokens: 4500,
  });
  const audited = auditTailoredResume(profile, tailored);
  const doc = await TailoredResumeDoc.create({
    userId,
    jobDescription: description.slice(0, 12_000),
    result: audited,
  });
  await emitEvent({
    userId,
    type: "resume.tailored",
    sourceBot: "resume",
    targetBot: "apply",
    payload: { tailoredResumeId: String(doc._id), missingSkills: audited.missingSkills },
  });
  return { id: String(doc._id), result: audited };
}

export async function resumePdf(result: TailoredResume) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fontBytes = await readFile(path.join(process.cwd(), "src/lib/fonts/NotoSans-Regular.ttf"));
  const font = await doc.embedFont(fontBytes, { subset: true });
  const bold = font;
  let page = doc.addPage([595, 842]);
  let y = 800;
  const margin = 48;
  const width = 595 - margin * 2;

  const newPage = () => {
    page = doc.addPage([595, 842]);
    y = 800;
  };

  const draw = (text: string, options: { size: number; bold?: boolean; color?: [number, number, number] }) => {
    const face = options.bold ? bold : font;
    const words = text.split(/\s+/);
    let line = "";
    const lines: string[] = [];
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (face.widthOfTextAtSize(next, options.size) > width) {
        if (line) lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    for (const row of lines) {
      if (y < 56) newPage();
      page.drawText(row, {
        x: margin,
        y,
        size: options.size,
        font: face,
        color: rgb(...(options.color ?? [0.12, 0.12, 0.12])),
      });
      y -= options.size + 4;
    }
  };

  draw(result.headline || "Resume", { size: 18, bold: true });
  y -= 6;
  draw(result.summary, { size: 10 });
  y -= 8;
  draw("Experience", { size: 13, bold: true });
  for (const job of result.experience) {
    draw(`${job.title} — ${job.company}`, { size: 11, bold: true });
    draw(`${job.start} – ${job.end}  ${job.location}`.trim(), { size: 9, color: [0.35, 0.35, 0.35] });
    for (const bullet of job.bullets) draw(`• ${bullet}`, { size: 10 });
    y -= 4;
  }
  draw("Skills", { size: 13, bold: true });
  draw(result.skills.join(", "), { size: 10 });
  y -= 6;
  if (result.projects.length) {
    draw("Projects", { size: 13, bold: true });
    for (const project of result.projects) {
      draw(`${project.name} — ${project.stack.join(", ")}`, { size: 11, bold: true });
      draw(project.description, { size: 10 });
    }
  }
  if (result.missingSkills.length || result.flaggedClaims.length) {
    y -= 8;
    draw("Review before sending", { size: 13, bold: true, color: [0.55, 0.25, 0.1] });
    if (result.missingSkills.length) {
      draw(`Missing skills: ${result.missingSkills.join(", ")}`, { size: 10 });
    }
    for (const flag of result.flaggedClaims) {
      draw(`• ${flag.claim} — ${flag.reason}`, { size: 9 });
    }
  }

  return doc.save();
}

export async function saveParsedProfile(
  userId: string,
  profile: unknown,
  resumeFileId: string,
) {
  return saveProfile(userId, profileSchema.parse(profile), resumeFileId);
}
