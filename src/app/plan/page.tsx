import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeskShell, PageHeader } from "@/components/desk-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PLANS, TASK_CREDITS } from "@/lib/plans";
import { getMe } from "@/lib/me";
import { formatReset } from "@/lib/me-view";

export const dynamic = "force-dynamic";

const COSTS = [
  { who: "Daakiya", what: "Mail draft", credits: TASK_CREDITS.email_draft },
  { who: "Daakiya", what: "Classify a job email", credits: TASK_CREDITS.email_classify },
  { who: "Daakiya", what: "Extract a job email", credits: TASK_CREDITS.email_extract },
  { who: "Darzi", what: "Tailor a resume", credits: TASK_CREDITS.resume_tailor },
  { who: "Darzi", what: "Parse an uploaded resume", credits: TASK_CREDITS.resume_parse },
  { who: "Harkara", what: "Suggested form answer", credits: TASK_CREDITS.form_answer },
  { who: "Munim", what: "Weekly summary", credits: TASK_CREDITS.weekly_summary },
] as const;

export default async function PlanPage() {
  const me = await getMe();
  if (!me) redirect("/signin");
  const plan = PLANS[me.plan.tier];
  const used = Math.max(0, me.credits.allowance - me.credits.left);
  const usedPercent = me.credits.allowance > 0 ? Math.round((used / me.credits.allowance) * 100) : 0;
  const reset = formatReset(me.credits.resetsAt);

  return (
    <Suspense fallback={null}>
      <DeskShell me={me}>
        <PageHeader back title="Plan" description="Your current plan, the credits left this period, and what each bot spends." />
        <Card>
          <CardHeader>
            <CardTitle>
              {plan.label} · {plan.price}
            </CardTitle>
            <CardDescription>
              {me.credits.left} of {me.credits.allowance} credits left. Resets {reset}.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <p className="text-sm">
              {used} of {me.credits.allowance} credits used
            </p>
            <Progress value={usedPercent} className="w-full" />
          </CardContent>
          <CardFooter>
            <Button render={<Link href="/pricing" />} nativeButton={false}>
              See plans
            </Button>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>What a credit spends</CardTitle>
            <CardDescription>Logging an application, follow-up reminders, and autofill do not spend credits.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {COSTS.map((cost) => (
                <li key={`${cost.who}-${cost.what}`} className="flex items-baseline justify-between gap-4">
                  <span>
                    {cost.who} · {cost.what}
                  </span>
                  <span className="font-medium tabular-nums">{cost.credits}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </DeskShell>
    </Suspense>
  );
}
