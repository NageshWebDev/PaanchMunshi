import mongoose, { Schema, type InferSchemaType, type Types } from "mongoose";
import { DEFAULT_MAIL_TIMES, DEFAULT_TIMEZONE, PLANS } from "@/lib/plans";

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, default: "" },
    image: { type: String, default: "" },
    googleSub: { type: String, default: "" },
    plan: { type: String, enum: ["free", "pro", "premium"], default: "free" },
    credits: {
      balance: { type: Number, default: PLANS.free.monthlyCredits },
      monthlyAllowance: { type: Number, default: PLANS.free.monthlyCredits },
      resetAt: { type: Date, required: true },
    },
    timezone: { type: String, default: DEFAULT_TIMEZONE },
    mailTimes: { type: [String], default: () => [...DEFAULT_MAIL_TIMES] },
    digestEmail: { type: Boolean, default: true },
    daakiyaCanSend: { type: Boolean, default: false },
    watchBoards: {
      naukri: { type: Boolean, default: true },
      linkedin: { type: Boolean, default: true },
      instahyre: { type: Boolean, default: true },
      indeed: { type: Boolean, default: true },
    },
    customJobSites: {
      type: [
        {
          name: { type: String, default: "" },
          domain: { type: String, default: "" },
          host: { type: String, default: "" },
          ats: { type: String, default: "" },
          enabled: { type: Boolean, default: true },
        },
      ],
      default: () => [],
    },
    boardMailAt: {
      naukri: Date,
      linkedin: Date,
      instahyre: Date,
      indeed: Date,
    },
    jobSitesConfirmed: { type: Boolean, default: false },
    gmail: {
      accessTokenEnc: { type: String, default: "" },
      accessTokenIv: { type: String, default: "" },
      accessTokenTag: { type: String, default: "" },
      refreshTokenEnc: { type: String, default: "" },
      refreshTokenIv: { type: String, default: "" },
      refreshTokenTag: { type: String, default: "" },
      expiresAt: { type: Date },
      email: { type: String, default: "" },
      scope: { type: String, default: "" },
    },
    extensionTokenHash: { type: String, default: "" },
    extensionTokenExpiresAt: { type: Date },
    schedulerIds: { type: [String], default: () => [] },
    lastMailCheckAt: { type: Date },
    extensionLastSeenAt: { type: Date },
    greetingSeen: { type: Boolean, default: false },
    lastBot: { type: String, default: "" },
    setupExpanded: { type: Boolean },
  },
  { timestamps: true },
);

const profileSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    personal: {
      fullName: { type: String, default: "" },
      email: { type: String, default: "" },
      phone: { type: String, default: "" },
      location: { type: String, default: "" },
      headline: { type: String, default: "" },
      summary: { type: String, default: "" },
      linkedin: { type: String, default: "" },
      portfolio: { type: String, default: "" },
      github: { type: String, default: "" },
    },
    experience: [
      {
        company: String,
        title: String,
        location: String,
        start: String,
        end: String,
        current: Boolean,
        bullets: [String],
      },
    ],
    skills: [String],
    projects: [
      {
        name: String,
        stack: [String],
        description: String,
        links: [{ label: String, url: String }],
      },
    ],
    certificates: [
      {
        name: String,
        issuer: String,
        date: String,
        fileId: { type: Schema.Types.ObjectId, ref: "StoredFile" },
      },
    ],
    education: [
      {
        school: String,
        degree: String,
        field: String,
        start: String,
        end: String,
      },
    ],
    screening: {
      currentCtc: { type: String, default: "" },
      expectedCtc: { type: String, default: "" },
      noticePeriod: { type: String, default: "" },
      locations: [String],
      workMode: { type: String, enum: ["remote", "hybrid", "onsite", "any"], default: "any" },
      willingToRelocate: { type: Boolean, default: false },
      currentCompany: { type: String, default: "" },
      currentTitle: { type: String, default: "" },
      yearsOfExperience: { type: String, default: "" },
      languages: [String],
      otherAnswers: [{ question: String, answer: String }],
      skillYears: [{ skill: String, years: String }],
      minMatch: { type: Number, default: 0 },
      excludedCompanies: [String],
      excludedStacks: [String],
    },
    resumeFileId: { type: Schema.Types.ObjectId, ref: "StoredFile" },
  },
  { timestamps: true },
);

const storedFileSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    key: { type: String, required: true },
    filename: { type: String, required: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    kind: { type: String, enum: ["resume", "certificate", "export"], required: true },
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
  },
  { timestamps: true },
);

const applicationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: String, required: true },
    role: { type: String, required: true },
    companyKey: { type: String, required: true },
    roleKey: { type: String, required: true },
    platform: {
      type: String,
      enum: ["linkedin", "naukri", "instahyre", "other"],
      default: "other",
    },
    link: { type: String, default: "" },
    dateApplied: { type: Date, default: () => new Date() },
    status: {
      type: String,
      enum: [
        "saved",
        "applied",
        "recruiter_outreach",
        "interview",
        "offer",
        "rejected",
        "withdrawn",
      ],
      default: "applied",
    },
    notes: { type: String, default: "" },
    source: { type: String, enum: ["manual", "mail", "extension"], default: "manual" },
    history: [
      {
        at: { type: Date, default: () => new Date() },
        status: String,
        note: String,
        source: String,
        mailId: { type: String },
        mailDate: { type: Date },
      },
    ],
  },
  { timestamps: true },
);

applicationSchema.index({ userId: 1, companyKey: 1, roleKey: 1 });

const eventSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true },
    sourceBot: { type: String, required: true },
    targetBot: { type: String, default: "" },
    payload: { type: Schema.Types.Mixed, default: {} },
    applicationId: { type: Schema.Types.ObjectId, ref: "Application" },
    status: { type: String, enum: ["handled", "failed"], default: "handled" },
  },
  { timestamps: true },
);

const taskSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    bot: { type: String, required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    detail: { type: String, default: "" },
    payload: { type: Schema.Types.Mixed, default: {} },
    applicationId: { type: Schema.Types.ObjectId, ref: "Application" },
    status: { type: String, enum: ["open", "done", "dismissed"], default: "open" },
    dueAt: { type: Date },
  },
  { timestamps: true },
);

taskSchema.index({ userId: 1, bot: 1, status: 1 });
taskSchema.index({ userId: 1, type: 1, status: 1, "payload.mailId": 1 });

const usageSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    task: { type: String, required: true },
    model: { type: String, required: true },
    fallbackUsed: { type: Boolean, default: false },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    cachedTokens: { type: Number, default: 0 },
    cacheWriteTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    credits: { type: Number, default: 0 },
    ok: { type: Boolean, default: true },
    error: { type: String, default: "" },
  },
  { timestamps: true },
);

const draftSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    gmailThreadId: { type: String, default: "" },
    gmailMessageId: { type: String, default: "" },
    gmailDraftId: { type: String, default: "" },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    status: { type: String, enum: ["pending", "sent", "discarded"], default: "pending" },
    applicationId: { type: Schema.Types.ObjectId, ref: "Application" },
    warning: { type: String, default: "" },
  },
  { timestamps: true },
);

const digestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["mail", "weekly"], required: true },
    periodKey: { type: String, default: "" },
    summary: { type: String, default: "" },
    items: { type: [Schema.Types.Mixed], default: [] },
    mailResults: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

digestSchema.index({ userId: 1, kind: 1, periodKey: 1 });

const processedMailSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    messageId: { type: String, required: true },
    status: { type: String, enum: ["done", "failed"], default: "done" },
  },
  { timestamps: true },
);

processedMailSchema.index({ userId: 1, messageId: 1 }, { unique: true });

const applyBatchSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: ["running", "done"], default: "running" },
    size: { type: Number, default: 10 },
  },
  { timestamps: true },
);

const applyJobSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: "ApplyBatch", required: true, index: true },
    url: { type: String, required: true },
    company: { type: String, default: "" },
    role: { type: String, default: "" },
    state: {
      type: String,
      enum: ["queued", "filtering", "applying", "needs_you", "applied", "skipped", "blocked"],
      default: "queued",
    },
    reason: { type: String, default: "" },
    question: { type: String, default: "" },
    options: { type: [String], default: [] },
    retries: { type: Number, default: 0 },
    leaseUntil: { type: Date },
    creditsCharged: { type: Boolean, default: false },
    tabId: { type: Number },
  },
  { timestamps: true },
);

applyJobSchema.index({ userId: 1, batchId: 1, state: 1 });

const deskSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    bot: { type: String, required: true },
    lastMailResults: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

deskSessionSchema.index({ userId: 1, bot: 1 }, { unique: true });

const tailoredResumeSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    jobDescription: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

function model<T>(name: string, schema: Schema<T>) {
  if (process.env.NODE_ENV === "development" && mongoose.models[name]) {
    mongoose.deleteModel(name);
  }
  return (mongoose.models[name] as mongoose.Model<T>) || mongoose.model<T>(name, schema);
}

export const User = model("User", userSchema);
export const Profile = model("Profile", profileSchema);
export const StoredFile = model("StoredFile", storedFileSchema);
export const Application = model("Application", applicationSchema);
export const BotEvent = model("BotEvent", eventSchema);
export const BotTask = model("BotTask", taskSchema);
export const Usage = model("Usage", usageSchema);
export const MailDraft = model("MailDraft", draftSchema);
export const Digest = model("Digest", digestSchema);
export const ProcessedMail = model("ProcessedMail", processedMailSchema);
export const ApplyBatch = model("ApplyBatch", applyBatchSchema);
export const ApplyJob = model("ApplyJob", applyJobSchema);
export const TailoredResumeDoc = model("TailoredResume", tailoredResumeSchema);
export const DeskSession = model("DeskSession", deskSessionSchema);

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export type ProfileDoc = InferSchemaType<typeof profileSchema> & { _id: Types.ObjectId };
