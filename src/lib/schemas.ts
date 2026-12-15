import { z } from "zod";
import { APPLICATION_STATUSES, PLATFORMS } from "@/lib/plans";

const text = z.string().trim().max(8000);

export const personalSchema = z.object({
  fullName: text.default(""),
  email: text.default(""),
  phone: text.default(""),
  location: text.default(""),
  headline: text.default(""),
  summary: text.max(4000).default(""),
  linkedin: text.default(""),
  portfolio: text.default(""),
  github: text.default(""),
});

export const experienceSchema = z.object({
  company: text.default(""),
  title: text.default(""),
  location: text.default(""),
  start: text.default(""),
  end: text.default(""),
  current: z.boolean().default(false),
  bullets: z.array(text).max(20).default([]),
});

export const projectSchema = z.object({
  name: text.default(""),
  stack: z.array(text).max(30).default([]),
  description: text.max(4000).default(""),
  links: z
    .array(z.object({ label: text.default(""), url: text.default("") }))
    .max(8)
    .default([]),
});

export const certificateSchema = z.object({
  name: text.default(""),
  issuer: text.default(""),
  date: text.default(""),
  fileId: z.string().default(""),
});

export const educationSchema = z.object({
  school: text.default(""),
  degree: text.default(""),
  field: text.default(""),
  start: text.default(""),
  end: text.default(""),
});

export const screeningSchema = z.object({
  currentCtc: text.default(""),
  expectedCtc: text.default(""),
  noticePeriod: text.default(""),
  locations: z.array(text).max(20).default([]),
  workMode: z.enum(["remote", "hybrid", "onsite", "any"]).default("any"),
  willingToRelocate: z.boolean().default(false),
  currentCompany: text.default(""),
  currentTitle: text.default(""),
  yearsOfExperience: text.default(""),
  languages: z.array(text).max(20).default([]),
  otherAnswers: z
    .array(z.object({ question: text.default(""), answer: text.max(4000).default("") }))
    .max(40)
    .default([]),
  skillYears: z
    .array(z.object({ skill: text.default(""), years: text.default("") }))
    .max(40)
    .default([]),
  minMatch: z.number().min(0).max(100).default(0),
  excludedCompanies: z.array(text).max(40).default([]),
  excludedStacks: z.array(text).max(40).default([]),
});

export const profileSchema = z.object({
  personal: personalSchema.prefault({}),
  experience: z.array(experienceSchema).max(20).default([]),
  skills: z.array(text).max(80).default([]),
  projects: z.array(projectSchema).max(20).default([]),
  certificates: z.array(certificateSchema).max(30).default([]),
  education: z.array(educationSchema).max(10).default([]),
  screening: screeningSchema.prefault({}),
});

export type ProfileData = z.infer<typeof profileSchema>;
export type ClientProfile = ProfileData & { resumeFileId: string | null };

export const emailClassSchema = z.object({
  label: z.enum(["invite", "update", "rejection", "interview", "other"]),
  company: z.string().nullable(),
  role: z.string().nullable(),
  date: z.string().nullable(),
  summary: z.string(),
  confidence: z.number().min(0).max(1),
  shouldDraft: z.boolean(),
});

export type EmailClassification = z.infer<typeof emailClassSchema>;

export const emailExtractSchema = z.object({
  company: z.string().nullable(),
  role: z.string().nullable(),
  date: z.string().nullable(),
});

export const draftSchema = z.object({
  subject: z.string(),
  body: z.string(),
});

export const tailoredSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(
    z.object({
      company: z.string(),
      title: z.string(),
      location: z.string(),
      start: z.string(),
      end: z.string(),
      bullets: z.array(z.string()),
    }),
  ),
  projects: z.array(
    z.object({
      name: z.string(),
      stack: z.array(z.string()),
      description: z.string(),
      links: z.array(z.string()),
    }),
  ),
  education: z.array(
    z.object({
      school: z.string(),
      degree: z.string(),
      field: z.string(),
      start: z.string(),
      end: z.string(),
    }),
  ),
  certificates: z.array(
    z.object({
      name: z.string(),
      issuer: z.string(),
      date: z.string(),
    }),
  ),
  missingSkills: z.array(z.string()),
  flaggedClaims: z.array(z.object({ claim: z.string(), reason: z.string() })),
});

export type TailoredResume = z.infer<typeof tailoredSchema>;

export const formAnswerSchema = z.object({
  answer: z.string(),
  grounded: z.boolean(),
  missing: z.string().nullable(),
});

export const daakiyaReplySchema = z.object({
  reply: z.string().trim().min(1).max(600),
});

export const weeklySummarySchema = z.object({
  headline: z.string(),
  bullets: z.array(z.string()),
  followUps: z.array(z.string()),
});

export type WeeklySummary = z.infer<typeof weeklySummarySchema>;

export const applicationPatchSchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  notes: z.string().max(8000).optional(),
  link: z.string().max(1000).optional(),
});

export const applicationInputSchema = z.object({
  company: z.string().trim().min(1).max(200),
  role: z.string().trim().min(1).max(200),
  platform: z.enum(PLATFORMS).default("other"),
  link: z.string().trim().max(1000).default(""),
  dateApplied: z.string().optional(),
  status: z.enum(APPLICATION_STATUSES).default("applied"),
  notes: z.string().max(8000).default(""),
});

export const settingsSchema = z
  .object({
    timezone: z.string().trim().min(1).max(80).optional(),
    mailTimes: z.array(z.string()).max(10).optional(),
    digestEmail: z.boolean().optional(),
    daakiyaCanSend: z.boolean().optional(),
    watchBoards: z
      .object({
        naukri: z.boolean().optional(),
        linkedin: z.boolean().optional(),
        instahyre: z.boolean().optional(),
        indeed: z.boolean().optional(),
      })
      .optional(),
  })
  .strict();

export const jobSitesSchema = z
  .object({
    boards: z
      .array(
        z.object({
          key: z.enum(["naukri", "linkedin", "instahyre", "indeed"]),
          enabled: z.boolean(),
        }),
      )
      .max(4),
    customSites: z
      .array(
        z.object({
          host: z.string().trim().min(1).max(120),
          name: z.string().trim().min(1).max(80),
          enabled: z.boolean(),
        }),
      )
      .max(20),
  })
  .strict();

export function emptyProfile(): ProfileData {
  return profileSchema.parse({});
}
