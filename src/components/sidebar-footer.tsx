"use client";

import Link from "next/link";
import { BriefcaseIcon, ChevronsUpDownIcon, CircleUserIcon, GlobeIcon, LogOutIcon, SettingsIcon, WalletIcon } from "lucide-react";
import { useMe } from "@/components/me-provider";
import { ResumeUploadButton } from "@/components/resume-upload-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { connectGmail } from "@/lib/connect-gmail";
import { jobSitesMenuLabel } from "@/lib/job-sites";
import { creditLevel, creditRatio, formatReset, type CreditLevel, type Me } from "@/lib/me-view";
import { PLANS } from "@/lib/plans";
import { signOutAction } from "@/lib/sign-out";
import { cn } from "@/lib/utils";

const BAR: Record<CreditLevel, string | undefined> = {
  healthy: undefined,
  warning: "bg-warning!",
  destructive: "bg-destructive!",
};

function initials(name: string, email: string) {
  const source = name.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "") || "?").toUpperCase();
}

export function UserAvatar({ name, email, image }: { name: string; email: string; image: string }) {
  return (
    <Avatar>
      {image ? <AvatarImage src={image} alt="" /> : null}
      <AvatarFallback>{initials(name, email)}</AvatarFallback>
    </Avatar>
  );
}

export function SidebarFooter() {
  const me = useMe();
  const level = creditLevel(me.credits.left, me.credits.allowance);

  return (
    <div className="flex w-full flex-col gap-2 px-3 pb-3 md:mt-auto">
      <Link
        href="/plan"
        className="flex flex-col gap-1.5 rounded-lg px-2.5 py-2 text-left hover:bg-muted"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium">{me.credits.left} credits left</span>
          <span className="shrink-0 text-xs text-muted-foreground">Resets {formatReset(me.credits.resetsAt)}</span>
        </span>
        <Progress
          value={creditRatio(me.credits.left, me.credits.allowance) * 100}
          indicatorClassName={BAR[level]}
          aria-label="Credits left"
        />
      </Link>
      <AccountMenu />
    </div>
  );
}

function AccountMenu() {
  const me = useMe();
  const displayName = me.name.trim() || me.email;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        className="flex w-full min-w-0 items-center gap-3 rounded-lg border border-border bg-background px-2.5 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
      >
        <UserAvatar name={me.name} email={me.email} image={me.image} />
        <span className="min-w-0 flex-1 truncate font-medium">{displayName}</span>
        <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        collisionAvoidance={{ side: "shift", align: "shift", fallbackAxisSide: "none" }}
        className="w-[300px]! max-w-[300px]! min-w-[300px]! rounded-2xl! border border-border p-1.5! shadow-md ring-0!"
      >
        <SetupCard me={me} />
        <MenuRow href="/desk/profile" icon={BriefcaseIcon} label="Hunt profile" chip={<ProfileChip me={me} />} />
        <MenuRow href="/desk/job-sites" icon={GlobeIcon} label="Job sites" subtitle={jobSitesMenuLabel(me.jobBoardsOn, me.jobSitesAdded)} />
        <MenuRow href="/account" icon={CircleUserIcon} label="Account" subtitle={me.email} />
        <MenuRow href="/settings" icon={SettingsIcon} label="Settings" subtitle={<GmailStatus me={me} />} />
        <MenuRow href="/plan" icon={WalletIcon} label={`${PLANS[me.plan.tier].label} plan`} subtitle={<CreditsStatus me={me} />} chip={<PlanChip me={me} />} />
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <DropdownMenuItem
            nativeButton
            className="w-full gap-3! rounded-lg px-2.5! py-2! text-destructive hover:bg-muted!"
            render={<button type="submit" className="w-full" />}
          >
            <LogOutIcon className="size-5" />
            Sign out
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SetupCard({ me }: { me: Me }) {
  const next = me.setup.next;
  if (!next) return null;
  const done = me.setup.steps.filter((step) => step.done).length;
  const total = me.setup.steps.length;
  return (
    <div className="mb-1 flex flex-col gap-2 rounded-lg border border-border bg-muted p-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">Finish setup</p>
        <p className="shrink-0 text-xs text-muted-foreground">
          {done} of {total} done
        </p>
      </div>
      <Progress value={(done / total) * 100} trackClassName="h-[5px]!" aria-label="Setup progress" />
      <p className="text-xs text-muted-foreground">Next: {next.label}</p>
      {next.cta === "Connect Gmail" ? (
        <form action={connectGmail}>
          <Button type="submit" className="w-full">
            {next.cta}
          </Button>
        </form>
      ) : next.cta === "Upload resume" ? (
        <div className="[&_button]:w-full">
          <ResumeUploadButton label={next.cta} size="default" />
        </div>
      ) : (
        <Button className="w-full" nativeButton={false} render={<Link href={next.href} />}>
          {next.cta}
        </Button>
      )}
    </div>
  );
}

function MenuRow({
  href,
  icon: Icon,
  label,
  subtitle,
  chip,
}: {
  href: string;
  icon: typeof CircleUserIcon;
  label: string;
  subtitle?: React.ReactNode;
  chip?: React.ReactNode;
}) {
  return (
    <DropdownMenuItem
      className="w-full min-w-0 gap-3! rounded-lg px-2.5! py-2! hover:bg-muted!"
      render={<Link href={href} />}
      nativeButton={false}
    >
      <Icon className="size-5 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{label}</span>
        {typeof subtitle === "string" ? (
          <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
        ) : subtitle ? (
          <span className="block min-w-0 text-xs text-muted-foreground">{subtitle}</span>
        ) : null}
      </span>
      {chip}
    </DropdownMenuItem>
  );
}

function ProfileChip({ me }: { me: Me }) {
  if (me.profileCompleteness >= 100) return null;
  return <Badge className="bg-warning/15! text-warning!">{me.profileCompleteness}% complete</Badge>;
}

function GmailStatus({ me }: { me: Me }) {
  if (me.gmail.connected && !me.gmail.needsReconnect) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="size-1.5 shrink-0 rounded-full bg-success" />
        <span className="truncate">Gmail connected</span>
      </span>
    );
  }
  const label = me.gmail.needsReconnect ? "Reconnect Gmail" : "Gmail not connected";
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-warning">
      <span className="size-1.5 shrink-0 rounded-full bg-warning" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function CreditsStatus({ me }: { me: Me }) {
  const level = creditLevel(me.credits.left, me.credits.allowance);
  return (
    <span className={cn(level === "warning" && "text-warning", level === "destructive" && "text-destructive")}>
      {me.credits.left} credits left
    </span>
  );
}

function PlanChip({ me }: { me: Me }) {
  if (me.plan.tier === "free") {
    return <Badge className="bg-accent! text-accent-foreground!">Upgrade</Badge>;
  }
  return <Badge variant="secondary">{PLANS[me.plan.tier].label}</Badge>;
}
