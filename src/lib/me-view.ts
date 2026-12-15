export type PlanTier = "free" | "pro" | "premium";

export type SetupStep = {
  key: string;
  label: string;
  done: boolean;
  href: string;
  cta: string;
  minutes: number;
  description?: string;
};

export type SetupNext = {
  label: string;
  href: string;
  cta: string;
};

export type Me = {
  name: string;
  email: string;
  image: string;
  plan: { tier: PlanTier };
  credits: { left: number; allowance: number; resetsAt: string };
  setup: { steps: SetupStep[]; next?: SetupNext };
  profileCompleteness: number;
  jobSitesAdded: number;
  jobBoardsOn: number;
  gmail: { connected: boolean; needsReconnect: boolean };
  resumeUploaded: boolean;
  extensionConnected: boolean;
  setupExpanded: boolean | null;
  greetingSeen: boolean;
  lastBot: string;
};

export type CreditLevel = "healthy" | "warning" | "destructive";

type Experience = { company?: string; title?: string };
type Education = { school?: string };

export type ProfileScoreInput = {
  personal?: {
    fullName?: string;
    email?: string;
    phone?: string;
    location?: string;
    headline?: string;
    summary?: string;
    linkedin?: string;
  };
  experience?: Experience[];
  skills?: string[];
  education?: Education[];
  screening?: { noticePeriod?: string; expectedCtc?: string };
};

const SETUP_STEPS: {
  key: string;
  label: string;
  description?: string;
  minutes: number;
  next: string;
  href: string;
  cta: string;
  done: (input: {
    gmail: boolean;
    resume: boolean;
    profileReady: boolean;
    jobSites: boolean;
    triedAction: boolean;
    hasApplication: boolean;
  }) => boolean;
}[] = [
  {
    key: "gmail",
    label: "Connect Gmail",
    minutes: 1,
    next: "connect Gmail so the Mail bot can start.",
    href: "/desk?bot=mail",
    cta: "Connect Gmail",
    done: (input) => input.gmail,
  },
  {
    key: "sites",
    label: "Pick job sites to watch",
    description: "Turn on Naukri, LinkedIn, Instahyre, or Indeed. Add a company site if you want.",
    minutes: 1,
    next: "turn on the job boards Daakiya should watch.",
    href: "/desk/job-sites",
    cta: "Pick job sites",
    done: (input) => input.jobSites,
  },
  {
    key: "resume",
    label: "Upload resume",
    description: "We read it and fill your hunt profile. You review everything before it's saved.",
    minutes: 1,
    next: "upload a resume for the hunt profile.",
    href: "/desk/profile",
    cta: "Upload resume",
    done: (input) => input.resume,
  },
  {
    key: "review",
    label: "Review hunt profile",
    description: "Check what we found and fix anything wrong.",
    minutes: 2,
    next: "review the hunt profile.",
    href: "/desk/profile",
    cta: "Review hunt profile",
    done: (input) => input.profileReady,
  },
  {
    key: "try",
    label: "Try one action",
    description: "Tailor a resume to a job, or check your inbox.",
    minutes: 1,
    next: "try one action with a bot.",
    href: "/desk?bot=resume",
    cta: "Try one action",
    done: (input) => input.triedAction,
  },
  {
    key: "track",
    label: "Track your first application",
    description: "Log an application from the Chrome extension or by hand.",
    minutes: 1,
    next: "track an application.",
    href: "/desk?bot=tracker",
    cta: "Track your first application",
    done: (input) => input.hasApplication,
  },
];

export function planTier(plan: string): PlanTier {
  if (plan === "pro" || plan === "premium") return plan;
  return "free";
}

export function creditLevel(left: number, allowance: number): CreditLevel {
  if (left <= 0) return "destructive";
  if (allowance > 0 && left / allowance < 0.2) return "warning";
  return "healthy";
}

export function creditRatio(left: number, allowance: number) {
  if (allowance <= 0) return 0;
  return Math.min(1, Math.max(0, left / allowance));
}

export function formatReset(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
}

export function profileCompleteness(profile: ProfileScoreInput | null) {
  const personal = profile?.personal;
  const text = [
    personal?.fullName,
    personal?.email,
    personal?.phone,
    personal?.location,
    personal?.headline,
    personal?.summary,
    personal?.linkedin,
  ];
  const checks = [
    ...text.map((value) => Boolean(value?.trim())),
    (profile?.experience ?? []).some((item) => item.company?.trim() || item.title?.trim()),
    (profile?.skills ?? []).some((skill) => skill.trim()),
    (profile?.education ?? []).some((item) => item.school?.trim()),
    Boolean(profile?.screening?.noticePeriod?.trim() || profile?.screening?.expectedCtc?.trim()),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function gmailState(gmail?: {
  refreshTokenEnc?: string | null;
  refreshTokenIv?: string | null;
  refreshTokenTag?: string | null;
  accessTokenEnc?: string | null;
  email?: string | null;
}) {
  const connected = Boolean(gmail?.refreshTokenEnc && gmail.refreshTokenIv && gmail.refreshTokenTag);
  const started = Boolean(gmail?.refreshTokenEnc || gmail?.accessTokenEnc || gmail?.email);
  return { connected, needsReconnect: !connected && started };
}

export function remainingSetupMinutes(steps: { done: boolean; minutes: number }[]) {
  return steps.reduce((sum, step) => sum + (step.done ? 0 : step.minutes), 0);
}

export function buildSetup(input: {
  gmail: boolean;
  resume: boolean;
  profileReady: boolean;
  jobSites: boolean;
  triedAction: boolean;
  hasApplication: boolean;
}): Me["setup"] {
  const steps = SETUP_STEPS.map((step) => ({
    key: step.key,
    label: step.label,
    done: step.done(input),
    href: step.href,
    cta: step.cta,
    minutes: step.minutes,
    ...(step.description ? { description: step.description } : {}),
  }));
  const open = SETUP_STEPS.find((step) => !step.done(input));
  return {
    steps,
    next: open ? { label: open.next, href: open.href, cta: open.cta } : undefined,
  };
}
