"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/desk-shell";
import { BotAvatar } from "@/components/bot-avatar";
import { UpgradeAlert } from "@/components/upgrade-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChoiceSelect } from "@/components/choice-select";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiGet, apiPatch } from "@/lib/browser";
import { BOTS } from "@/lib/bots";
import { CREDIT_COSTS, PLANS, TASK_CREDITS, type PlanId } from "@/lib/plans";

const ZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
];

type Settings = {
  user: {
    plan: PlanId;
    credits: number;
    allowance: number;
    timezone: string;
    mailTimes: string[];
    digestEmail: boolean;
    daakiyaCanSend: boolean;
    resetAt: string;
  };
  usage: {
    id: string;
    task: string;
    model: string;
    credits: number;
    costUsd: number;
    inputTokens: number;
    cachedTokens: number;
    ok: boolean;
    createdAt: string;
  }[];
};

export function SettingsForm() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [times, setTimes] = useState<string[]>(["08:00", "20:00"]);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setError(null);
    apiGet<Settings>("/api/settings", { timeoutMs: 8_000 })
      .then((data) => {
        setSettings(data);
        setTimes(data.user.mailTimes);
      })
      .catch((reason: Error) => {
        console.error("Settings load failed", reason);
        setError(reason.message);
      });
  }

  useEffect(() => {
    let active = true;
    apiGet<Settings>("/api/settings", { timeoutMs: 8_000 })
      .then((data) => {
        if (!active) return;
        setSettings(data);
        setTimes(data.user.mailTimes);
      })
      .catch((reason: Error) => {
        console.error("Settings load failed", reason);
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (settings && window.location.hash === "#billing") {
      document.getElementById("billing")?.scrollIntoView();
    }
  }, [settings]);

  if (!settings) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          back
          title="Settings"
          description="Mail checks default to 8:00 and 20:00 in your timezone. You can set up to 10 times. Changing them reschedules the queue."
        />
        {error ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm">Settings could not be loaded.</p>
            <Button type="button" variant="outline" onClick={load}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        )}
      </div>
    );
  }

  function save(patch: Record<string, unknown>) {
    setError(null);
    apiPatch<{ user: Settings["user"] }>("/api/settings", patch)
      .then((data) => {
        setSettings((current) => (current ? { ...current, user: data.user } : current));
        setTimes(data.user.mailTimes);
        toast.success(data.user ? "Settings saved" : "Saved");
      })
      .catch((reason: Error) => setError(reason.message));
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back
        title="Settings"
        description="Mail checks default to 8:00 and 20:00 in your timezone. You can set up to 10 times. Changing them reschedules the queue."
      />
      <UpgradeAlert message={error} />
      <Card>
        <CardHeader>
          <CardTitle>Schedule</CardTitle>
          <CardDescription>
            {settings.user.credits} credits left. Resets {new Date(settings.user.resetAt).toLocaleDateString("en-IN")}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <FieldGroup>
            <Field>
              <FieldLabel>Timezone</FieldLabel>
              <ChoiceSelect
                value={settings.user.timezone}
                onValueChange={(timezone) => save({ timezone })}
                options={ZONES.map((zone) => ({ value: zone, label: zone }))}
              />
            </Field>
            {times.map((time, index) => (
              <Field key={`${time}-${index}`}>
                <FieldLabel>Check {index + 1}</FieldLabel>
                <Input
                  type="time"
                  value={time}
                  onChange={(event) =>
                    setTimes((current) => current.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))
                  }
                />
              </Field>
            ))}
          </FieldGroup>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={times.length >= 10}
              onClick={() => setTimes((current) => [...current, "12:00"])}
            >
              Add time
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={times.length <= 1}
              onClick={() => setTimes((current) => current.slice(0, -1))}
            >
              Remove last
            </Button>
            <Button type="button" onClick={() => save({ mailTimes: times })}>
              Save times
            </Button>
          </div>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="digest">Email me the digest</FieldLabel>
            <Switch
              id="digest"
              checked={settings.user.digestEmail}
              onCheckedChange={(digestEmail) => save({ digestEmail })}
            />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Bot settings</CardTitle>
          <CardDescription>Permissions for each munshi.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {BOTS.map((bot) => (
            <div key={bot.id} className="flex items-start gap-3">
              <BotAvatar botId={bot.id} size={40} quiet />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm font-medium">{bot.name}</p>
                {bot.id === "mail" ? (
                  <p className="text-sm text-foreground/70">
                    He drafts first. With this on, “send it” sends that draft. With it off, you click Send.
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">Settings coming soon</p>
                )}
              </div>
              {bot.id === "mail" ? (
                <Switch
                  id="daakiya-send"
                  className="mt-0.5 shrink-0"
                  aria-label="Allow Daakiya to send mail"
                  checked={settings.user.daakiyaCanSend}
                  onCheckedChange={(daakiyaCanSend) => save({ daakiyaCanSend })}
                />
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
      <Card id="billing">
        <CardHeader>
          <CardTitle>Billing</CardTitle>
          <CardDescription>
            {settings.user.credits} of {settings.user.allowance} credits left. Resets{" "}
            {new Date(settings.user.resetAt).toLocaleDateString("en-IN")}. Checkout is not connected yet.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>A tailored resume costs {CREDIT_COSTS.resumeTailor} credits. A mail draft costs {CREDIT_COSTS.mailDraft}.</p>
          <p>
            Classifying a job email costs {TASK_CREDITS.email_classify}. A suggested form answer costs {TASK_CREDITS.form_answer}. A weekly
            summary costs {TASK_CREDITS.weekly_summary}.
          </p>
          <p className="text-foreground/70">Logging an application, follow-up reminders, and autofill from your hunt profile do not spend credits.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Plan</CardTitle>
          <CardDescription>
            A plan changes only after a verified payment. This page cannot upgrade or refill credits.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {(Object.keys(PLANS) as PlanId[]).map((plan) => (
            <Button
              key={plan}
              type="button"
              variant={settings.user.plan === plan ? "default" : "outline"}
              disabled
            >
              {PLANS[plan].label} · {PLANS[plan].monthlyCredits} credits · {PLANS[plan].price}
            </Button>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Usage</CardTitle>
          <CardDescription>Tokens and estimated gateway cost for each model call.</CardDescription>
        </CardHeader>
        <CardContent>
          {settings.usage.length === 0 ? (
            <p className="text-sm text-foreground/70">No model calls yet.</p>
          ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Credits</TableHead>
                <TableHead>USD</TableHead>
                <TableHead>Cached</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {settings.usage.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.task}</TableCell>
                  <TableCell>{row.model}</TableCell>
                  <TableCell>{row.ok ? row.credits : "failed"}</TableCell>
                  <TableCell>{row.costUsd.toFixed(5)}</TableCell>
                  <TableCell>{row.cachedTokens}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
