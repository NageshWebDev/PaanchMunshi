import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, ClockIcon, InfoIcon } from "lucide-react";
import { MarketingFrame } from "@/components/marketing-frame";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_NAME } from "@/lib/brand";
import { CREDIT_COSTS, MAX_MAIL_TIMES, PLANS, TASK_CREDITS, type PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing",
  description: `Free, Pro, and Premium plans for ${APP_NAME}. Credits reset every month.`,
  openGraph: {
    title: `Pricing · ${APP_NAME}`,
    description: `Free, Pro, and Premium plans for ${APP_NAME}.`,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: APP_NAME }],
  },
};

const PLAN_ORDER: PlanId[] = ["free", "pro", "premium"];

const PLAN_NOTE: Record<PlanId, string | null> = {
  free: null,
  pro: "10× Free credits",
  premium: "4× Pro credits",
};

const INCLUDED = [
  "Gmail job-mail watch",
  "Resume tailoring",
  "Chrome extension autofill",
  "Application tracker + follow-up reminders",
  `Custom mail-check times (up to ${MAX_MAIL_TIMES}/day)`,
];

function priceAmount(price: string) {
  return price.replace(/\/mo$/, "");
}

function monthlyCount(credits: number, cost: number) {
  return Math.floor(credits / cost).toLocaleString("en-IN");
}

export default function PricingPage() {
  return (
    <MarketingFrame>
      <section className="mx-auto w-full max-w-6xl px-4 py-12 md:px-6 md:py-20">
        <div className="mb-8 flex max-w-2xl flex-col gap-3">
          <h1 className="text-4xl tracking-tight text-balance sm:text-5xl">Pricing</h1>
          <p className="text-sm text-muted-foreground md:text-base">
            Every plan includes the same crew. You pay for how many AI actions you can run each month.
          </p>
          <p className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
            <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>Checkout isn’t connected yet — Upgrade opens sign-in.</span>
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PLAN_ORDER.map((id) => {
            const plan = PLANS[id];
            const popular = id === "pro";
            return (
              <div key={id} className={cn("min-w-0 rounded-xl", popular && "ring-2 ring-primary")}>
                <Card className="h-full">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle>{plan.label}</CardTitle>
                      {popular ? <Badge>Most popular</Badge> : null}
                    </div>
                    <p className="font-heading text-4xl tracking-tight">{priceAmount(plan.price)}</p>
                    <p className="text-sm text-muted-foreground">per month · credits reset monthly</p>
                    <p className="flex items-center justify-between gap-3 text-sm leading-5">
                      <span className="font-medium">{plan.monthlyCredits.toLocaleString("en-IN")} credits</span>
                      {PLAN_NOTE[id] ? <Badge variant="secondary">{PLAN_NOTE[id]}</Badge> : null}
                    </p>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <ul className="flex flex-col gap-1.5 text-sm leading-5">
                      <li>Tailored resumes ≈ {monthlyCount(plan.monthlyCredits, CREDIT_COSTS.resumeTailor)} / mo</li>
                      <li>Mail drafts ≈ {monthlyCount(plan.monthlyCredits, CREDIT_COSTS.mailDraft)} / mo</li>
                    </ul>
                    <div className="flex flex-col gap-2">
                      <p className="text-sm font-medium">Includes</p>
                      <ul className="flex flex-col gap-2.5">
                        {INCLUDED.map((feature) => (
                          <li key={feature} className="flex items-start gap-2 text-sm leading-5">
                            <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                            <span>{feature}</span>
                          </li>
                        ))}
                        <li className="flex items-start gap-2 text-sm leading-5">
                          <ClockIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <span>
                            Interview prep
                            <span className="text-muted-foreground"> · Coming soon</span>
                          </span>
                        </li>
                      </ul>
                    </div>
                  </CardContent>
                  <CardFooter className="mt-auto">
                    {/* TODO: Point Upgrade at checkout once billing exists. */}
                    <Link href="/signin" className={cn(buttonVariants(), "w-full")}>
                      {id === "free" ? "Start free" : "Upgrade"}
                    </Link>
                  </CardFooter>
                </Card>
              </div>
            );
          })}
        </div>
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>What are credits?</CardTitle>
            <p className="text-sm text-muted-foreground">
              Credits pay for AI actions and reset every month. ~1 tailored resume ≈ {CREDIT_COSTS.resumeTailor}{" "}
              credits. ~1 mail draft ≈ {CREDIT_COSTS.mailDraft} credits. Logging an application, a follow-up reminder,
              and autofill from your hunt profile do not spend credits. A suggested answer for a blank form field
              costs {TASK_CREDITS.form_answer} credit.
            </p>
          </CardHeader>
        </Card>
      </section>
    </MarketingFrame>
  );
}
