export const BOT_IDS = ["mail", "resume", "apply", "tracker", "interview"] as const;

export type BotId = (typeof BOT_IDS)[number];

export type BotStatus = "idle" | "working" | "needs-you" | "sleeping" | "happy" | "loading";

export type BotAccessory = "envelope" | "scissors" | "lightning" | "ledger" | "star";

export type BotConfig = {
  id: BotId;
  name: string;
  role: string;
  color: string;
  accessory: BotAccessory;
  href: string;
  intro: string;
  summary: string;
  actionLabel: string;
  comingSoon: boolean;
  blurbs: string[];
  intros: string[];
  can: { icon: "mail" | "search" | "pen" | "scissors" | "file" | "spark" | "bolt" | "list" | "bell"; text: string }[];
  asks: string[];
};

export const BOTS: BotConfig[] = [
  {
    id: "mail",
    name: "Daakiya",
    role: "Mail",
    color: "#F26B5B",
    accessory: "envelope",
    href: "/desk/mail",
    intro: "I read your job mail and draft replies for you to approve.",
    summary: "Reads job mail and drafts replies",
    actionLabel: "Check mail now",
    comingSoon: false,
    blurbs: [
      "Daakiya reads your job mail and drafts replies for you to send.",
      "Daakiya watches job mail and drafts replies. You click Send.",
    ],
    intros: [
      "I'm Daakiya. I read job mail and draft replies for you to approve. I never send. You click Send.",
      "Mail is my desk. I sort job emails and write reply drafts. Sending stays with you.",
    ],
    can: [
      { icon: "mail", text: "Read job mail from Naukri, LinkedIn, Instahyre and Indeed" },
      { icon: "search", text: "Find mail by company, role or date" },
      { icon: "pen", text: "Draft replies on the card — you click Send" },
    ],
    asks: ["What can you do for me?", "What will you read in my Gmail?", "Will you send emails without asking me?"],
  },
  {
    id: "resume",
    name: "Darzi",
    role: "Resume",
    color: "#8B5CC7",
    accessory: "scissors",
    href: "/desk/resume",
    intro: "I tailor your resume to each job, using only facts from your profile.",
    summary: "Tailors a resume from your profile",
    actionLabel: "Tailor resume",
    comingSoon: false,
    blurbs: [
      "Darzi tailors your resume to each role from your Hunt profile.",
      "Darzi fits your resume to one role, using only your Hunt profile.",
    ],
    intros: [
      "I'm Darzi. I tailor your resume to a role using only facts from your Hunt profile. I don't invent experience.",
      "I rewrite your resume for one job at a time. If it isn't on your profile, I leave it out.",
    ],
    can: [
      { icon: "scissors", text: "Tailor your resume to one job description" },
      { icon: "file", text: "Rewrite it from facts already on your Hunt profile" },
      { icon: "spark", text: "Show the tailored resume so you can review it" },
    ],
    asks: ["Tailor my resume to a job", "Show my last tailored resume", "What does tailoring cost?"],
  },
  {
    id: "apply",
    name: "Harkara",
    role: "Apply",
    color: "#F5B71F",
    accessory: "lightning",
    href: "/desk/apply",
    intro: "I apply on Naukri from your Chrome window and submit when the site confirms it.",
    summary: "Applies on Naukri and submits",
    actionLabel: "Open apply",
    comingSoon: false,
    blurbs: [
      "Harkara applies on job boards for you.",
      "Harkara fills and submits applications for you.",
    ],
    intros: [
      "I'm Harkara. I apply on Naukri from your Chrome window and submit when the site shows Applied.",
      "I fill Naukri applications for you. Your laptop stays open, and I submit only after the site confirms it.",
    ],
    can: [
      { icon: "bolt", text: "Fill Naukri applications from your Chrome window" },
      { icon: "pen", text: "Submit when the site confirms the application" },
      { icon: "list", text: "Run a batch while your laptop and Chrome stay open" },
    ],
    asks: ["Apply to Naukri jobs", "How does a batch work?", "Create an extension token"],
  },
  {
    id: "tracker",
    name: "Munim",
    role: "Tracker",
    color: "#1FB5A8",
    accessory: "ledger",
    href: "/desk/tracker",
    intro: "I keep the ledger of every application and remind you to follow up.",
    summary: "Keeps the ledger and follow-ups",
    actionLabel: "Open tracker",
    comingSoon: false,
    blurbs: [
      "Munim tracks your applications.",
      "Munim keeps the ledger of where you've applied.",
    ],
    intros: [
      "I'm Munim. I keep the ledger of your applications and remind you to follow up.",
      "I track where each application stands. I don't apply or rewrite your resume.",
    ],
    can: [
      { icon: "list", text: "Keep a ledger of the roles you have applied to" },
      { icon: "search", text: "Show the status of each application" },
      { icon: "bell", text: "Surface follow-ups that are waiting" },
    ],
    asks: ["What can you do for me?", "Show my applications", "Log an application"],
  },
  {
    id: "interview",
    name: "Ustaad",
    role: "Interview",
    color: "#2D8CE6",
    accessory: "star",
    href: "/desk/interview",
    intro: "I'll help you prepare for interviews.",
    summary: "Coming soon. Interview prep",
    actionLabel: "View tasks",
    comingSoon: true,
    blurbs: [
      "Ustaad helps with interview prep — coming soon.",
      "Ustaad is the interview munshi. That desk isn't open yet.",
    ],
    intros: [
      "I'm Ustaad. I'll help with interview prep. That desk isn't open yet.",
      "Interview prep is my job, and it isn't ready yet.",
    ],
    can: [{ icon: "spark", text: "Prepare you for interviews" }],
    asks: ["What can you do?"],
  },
];

export type BotActivity = {
  id: string;
  text: string;
  at: string;
};

export type BotLive = {
  id: BotId;
  status: BotStatus;
  lastAction: { text: string; at: string } | null;
  nextRunAt: string | null;
  nextRunLabel: string | null;
  activity: BotActivity[];
};

const STATUS_LABEL: Record<BotStatus, string> = {
  idle: "Idle",
  working: "Working",
  "needs-you": "Needs you",
  sleeping: "Sleeping",
  happy: "Happy",
  loading: "Loading",
};

export function statusLabel(status: BotStatus) {
  return STATUS_LABEL[status];
}

export function botById(id: string) {
  return BOTS.find((bot) => bot.id === id);
}

export function deskChatHref(id: BotId) {
  return `/desk?bot=${id}`;
}

export function botName(id: string) {
  return botById(id)?.name ?? id;
}

export function handoffLabel(type: string) {
  return type.replaceAll(".", " ");
}

export function isBotId(id: string): id is BotId {
  return (BOT_IDS as readonly string[]).includes(id);
}
