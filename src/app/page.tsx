import type { Metadata } from "next";
import { ArrowRightIcon, LockIcon, MousePointerClickIcon, ShieldCheckIcon } from "lucide-react";
import { auth } from "@/auth";
import { CrewCluster } from "@/components/crew-cluster";
import { GoogleSignIn } from "@/components/google-sign-in";
import { MarketingFrame } from "@/components/marketing-frame";
import { BotAvatar } from "@/components/bot-avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { BOTS, botById, type BotId } from "@/lib/bots";
import { PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  description: APP_DESCRIPTION,
  openGraph: {
    title: APP_NAME,
    description: APP_DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${APP_NAME}. ${APP_TAGLINE}` }],
  },
};

const TRUST = [
  { icon: MousePointerClickIcon, label: "Nothing is sent without your click" },
  { icon: LockIcon, label: "Encrypted data" },
  { icon: ShieldCheckIcon, label: "Free plan available" },
];

const CREW_COPY: Record<BotId, string> = {
  mail: "Reads recruiter emails and drafts “thanks, interested” replies for you to send.",
  resume: "Rewrites your resume bullets to match a JD — never invents experience.",
  apply: "Applies on Naukri from your own Chrome session and submits after the site confirms Applied.",
  tracker: "Tracks Applied → Interview → Offer and reminds you to follow up.",
  interview: "Interview prep is coming soon.",
};

const FLOW: { id: BotId; caption: string }[] = [
  {
    id: "mail",
    caption: "Watches Gmail for job mail and drafts replies you approve. Never sends alone.",
  },
  {
    id: "resume",
    caption: "Tailors your resume to that role, using only facts from your hunt profile.",
  },
  {
    id: "apply",
    caption: "Applies on Naukri through the Chrome extension and submits after the site shows Applied.",
  },
  {
    id: "tracker",
    caption: "Logs every application and nudges you to follow up.",
  },
];

export default async function HomePage() {
  const session = await auth();
  const signedIn = Boolean(session?.user);

  return (
    <MarketingFrame>
      <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-12 md:px-6 md:py-20 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <Badge className="h-7 rounded-full px-3 text-sm">For Indian job seekers</Badge>
          <h1 className="max-w-xl text-4xl tracking-tight text-balance sm:text-5xl">{APP_TAGLINE}</h1>
          <p className="max-w-xl text-base text-muted-foreground md:text-lg">
            {APP_NAME} keeps your resume, screening answers, and applications in one place, with Daakiya, Darzi,
            Harkara, and Munim in one crew (Ustaad coming soon).
          </p>
          {signedIn ? null : (
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <GoogleSignIn />
            </div>
          )}
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-5 sm:gap-y-2">
            {TRUST.map((item) => (
              <li key={item.label} className="flex items-center gap-2">
                <item.icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
                {item.label}
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <CrewCluster />
        </div>
      </section>

      <section id="how-it-works" className="reveal-in scroll-mt-20 mx-auto w-full max-w-6xl px-4 py-12 md:px-6 md:py-20">
        <div className="mb-8 flex max-w-2xl flex-col gap-2">
          <h2 className="text-3xl tracking-tight sm:text-4xl">How it works</h2>
          <p className="text-sm text-muted-foreground md:text-base">
            A normal day, from the recruiter’s email to the follow-up.
          </p>
        </div>
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-4 md:gap-4">
          {FLOW.map((step, index) => {
            const bot = botById(step.id);
            if (!bot) return null;
            return (
              <li key={step.id} className="relative min-w-0">
                <Card className="h-full">
                  <CardHeader className="h-full">
                    <div className="flex items-center gap-3 md:flex-col md:items-start">
                      <BotAvatar botId={bot.id} size={72} status="idle" />
                      <div className="flex min-w-0 flex-col gap-1">
                        <CardTitle>
                          {bot.name}
                          <span className="text-muted-foreground"> · {bot.role}</span>
                        </CardTitle>
                        <CardDescription>{step.caption}</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                </Card>
                {index < FLOW.length - 1 ? (
                  <ArrowRightIcon
                    aria-hidden="true"
                    className="absolute top-1/2 -right-3 z-10 hidden size-4 -translate-y-1/2 bg-background text-primary md:block"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex w-fit max-w-full items-center gap-3 rounded-xl bg-muted px-3 py-2 ring-1 ring-foreground/10">
          <BotAvatar botId="interview" size={48} status="idle" />
          <div className="min-w-0">
            <p className="text-sm font-medium">Ustaad · Interview</p>
            <p className="text-sm text-muted-foreground">Interview prep · coming soon</p>
          </div>
        </div>
        <p className="mt-4 text-sm font-medium">You stay the one who clicks Send and Submit.</p>
        <p className="mt-2 text-base text-foreground">
          Credits power AI actions (mail drafts, tailored resumes). Free gets {PLANS.free.monthlyCredits} credits/mo.
        </p>
      </section>

      <section className="reveal-in mx-auto w-full max-w-6xl px-4 py-12 md:px-6 md:py-20">
        <div className="mb-8 flex max-w-2xl flex-col gap-2">
          <h2 className="text-3xl tracking-tight sm:text-4xl">Meet your crew</h2>
          <p className="text-sm text-muted-foreground md:text-base">
            Five munshis share one profile and one tracker.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6">
          {BOTS.map((bot, index) => (
            <Card
              key={bot.id}
              className={cn("h-full lg:col-span-2", index === 3 && "lg:col-start-2")}
            >
              <div aria-hidden className="-mt-(--card-spacing) h-1 w-full" style={{ backgroundColor: bot.color }} />
              <CardHeader>
                <BotAvatar botId={bot.id} size={96} status="idle" />
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>
                    {bot.name} · {bot.role}
                  </CardTitle>
                  {bot.comingSoon ? <Badge variant="secondary">Coming soon</Badge> : null}
                </div>
                <CardDescription>{CREW_COPY[bot.id]}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>
    </MarketingFrame>
  );
}
