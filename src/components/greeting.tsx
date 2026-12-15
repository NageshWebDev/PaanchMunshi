"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { BotAvatar } from "@/components/bot-avatar";
import { useMe } from "@/components/me-provider";
import { ResumeUploadButton } from "@/components/resume-upload-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BOTS } from "@/lib/bots";
import { connectGmail } from "@/lib/connect-gmail";
import { crewChip, greetingSubheading, greetingTitle, setupHint, type ChipTone } from "@/lib/crew-status";
import type { SetupStep } from "@/lib/me-view";
import { cn } from "@/lib/utils";

const COPY: Record<(typeof BOTS)[number]["id"], string> = {
  mail: "Checks your inbox twice a day, updates your tracker and drafts replies for you to approve.",
  resume: "Tailors your resume to a job description and flags skills you're missing. Never invents facts.",
  apply: "Applies on Naukri from your Chrome window, then submits when the site confirms it.",
  tracker: "Keeps every application in one place, sends follow-up reminders and a weekly summary.",
  interview: "Practice questions and prep notes for each interview. Arriving in a later update.",
};

const TONE: Record<ChipTone, string> = {
  success: "border-transparent bg-success/15! text-success!",
  warning: "border-transparent bg-warning/15! text-warning!",
  muted: "border-transparent bg-muted! text-muted-foreground!",
};

export function Greeting() {
  const me = useMe();
  const facts = { gmail: me.gmail.connected, resume: me.resumeUploaded, extension: me.extensionConnected };

  return (
    <div className="@container mx-auto flex w-full max-w-[960px] flex-col gap-6 pb-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl tracking-tight text-balance sm:text-4xl" suppressHydrationWarning>
          {greetingTitle(me.name, me.email, new Date())}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground md:text-base">{greetingSubheading(Boolean(me.setup.next))}</p>
      </div>

      {me.setup.next ? <SetupCard steps={me.setup.steps} /> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-medium tracking-wide text-muted-foreground">YOUR CREW</h2>
        <ul className="flex flex-wrap justify-center gap-3">
          {BOTS.map((bot) => {
            const chip = crewChip(bot.id, facts);
            const href = `/desk?bot=${bot.id}`;
            return (
              <li
                key={bot.id}
                className={cn(
                  "relative flex w-full min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 transition-colors sm:w-[calc((100%-0.75rem)/2)] @min-[40rem]:w-[calc((100%-1.5rem)/3)]!",
                  bot.comingSoon ? "opacity-60" : "hover:border-foreground/40",
                )}
              >
                {bot.comingSoon ? null : (
                  <Link
                    href={href}
                    aria-label={`${bot.name}, ${bot.role}`}
                    className="absolute inset-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
                  />
                )}
                <div className="pointer-events-none flex items-center gap-2">
                  <BotAvatar botId={bot.id} size={44} quiet />
                  <div className="min-w-0 text-left">
                    <p className="truncate font-medium">{bot.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{bot.role}</p>
                  </div>
                </div>
                <p className="pointer-events-none text-[13px] leading-5 text-muted-foreground">{COPY[bot.id]}</p>
                <div className="mt-auto flex items-center justify-between gap-2">
                  <Badge className={TONE[chip.tone]}>{chip.label}</Badge>
                  {bot.comingSoon ? (
                    <Button type="button" variant="outline" size="sm" className="border-border bg-background" disabled>
                      Open
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="relative z-10 border-border bg-background"
                      nativeButton={false}
                      render={<Link href={href} />}
                    >
                      Open
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

const SETUP_LIST_ID = "finish-setup-steps";

function SetupCard({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((step) => step.done).length;
  const total = steps.length;
  const current = steps.find((step) => !step.done);
  const [open, setOpen] = useState(false);

  if (!current) return null;

  return (
    <section className="group relative rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-base">Finish setup</h2>
        <SetupBar done={done} total={total} />
        <span className="shrink-0 text-sm text-muted-foreground">
          {done} of {total}
        </span>
        <span className="min-w-0 text-sm text-muted-foreground">Next: {current.label}</span>
        <div className="ml-auto shrink-0">
          <StepButton step={current} />
        </div>
      </div>
      <p className="mt-2 max-w-[560px] text-[13px] text-muted-foreground">{setupHint(done, total)}</p>
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className={cn("overflow-hidden", open ? "" : "pointer-events-none")} inert={open ? undefined : true}>
          <div
            className={cn(
              "border-t border-border pt-3 transition-opacity duration-300 ease-out motion-reduce:transition-none",
              open ? "mt-3 opacity-100" : "opacity-0",
            )}
          >
            <ol id={SETUP_LIST_ID} className="flex flex-col gap-2.5">
              {steps.map((step) => (
                <StepRow key={step.key} step={step} current={step.key === current.key} />
              ))}
            </ol>
          </div>
        </div>
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={SETUP_LIST_ID}
        aria-label={open ? "Hide steps" : "All steps"}
        onClick={() => setOpen((value) => !value)}
        className="absolute bottom-0 left-1/2 z-10 flex size-7 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-100 outline-none transition-opacity duration-200 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring"
      >
        <ChevronDownIcon className={cn("size-4 transition-transform duration-300 ease-out motion-reduce:transition-none", open && "rotate-180")} />
      </button>
    </section>
  );
}

function SetupBar({ done, total }: { done: number; total: number }) {
  const width = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div
      className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-foreground/15"
      role="progressbar"
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-label="Setup progress"
    >
      <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${width}%` }} />
    </div>
  );
}

function StepRow({ step, current }: { step: SetupStep; current: boolean }) {
  const done = step.done;
  return (
    <li aria-current={current ? "step" : undefined} className="flex min-w-0 items-center gap-3">
      {done ? (
        <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
          <CheckIcon className="size-2.5" />
        </span>
      ) : (
        <span className={cn("size-4 shrink-0 rounded-full border-2", current ? "border-primary" : "border-border")} aria-hidden="true" />
      )}
      <span className={cn("truncate text-sm", current ? "font-medium text-foreground" : "text-muted-foreground")}>{step.label}</span>
    </li>
  );
}

function StepButton({ step }: { step: SetupStep }) {
  if (step.cta === "Connect Gmail") {
    return (
      <form action={connectGmail}>
        <Button type="submit" size="sm">
          {step.cta}
        </Button>
      </form>
    );
  }
  if (step.cta === "Upload resume") {
    return <ResumeUploadButton label={step.cta} />;
  }
  return (
    <Button size="sm" nativeButton={false} render={<Link href={step.href} />}>
      {step.cta}
    </Button>
  );
}
