"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, InfoIcon, Link2Icon, Loader2Icon, LockIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { BotAvatar } from "@/components/bot-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { apiGet, apiPut } from "@/lib/browser";
import { ATS_LABELS, enabledMatchPatterns, parseCareerLink } from "@/lib/job-sites";
import { readWatchBoards, type WatchBoard, type WatchBoards } from "@/lib/mail-query";

type BoardRow = {
  key: WatchBoard;
  label: string;
  enabled: boolean;
  lastMailAt: string | null;
};

type CustomRow = {
  host: string;
  name: string;
  ats?: string;
  enabled: boolean;
};

type JobSites = {
  boards: BoardRow[];
  customSites: CustomRow[];
  matches: string[];
};

function matchesFor(sites: JobSites) {
  const watch = readWatchBoards(Object.fromEntries(sites.boards.map((board) => [board.key, board.enabled])) as Partial<WatchBoards>);
  return enabledMatchPatterns(watch, sites.customSites);
}

function tellExtension(matches: string[], request?: string[]) {
  window.dispatchEvent(new CustomEvent("pm-job-sites", { detail: { matches, request: request ?? [] } }));
}

export function JobSitesForm() {
  const router = useRouter();
  const [sites, setSites] = useState<JobSites | null>(null);
  const [draft, setDraft] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const sitesRef = useRef<JobSites | null>(null);
  const savedRef = useRef<JobSites | null>(null);
  const intentRef = useRef<JobSites | null>(null);
  const queueRef = useRef(Promise.resolve());
  sitesRef.current = sites;

  useEffect(() => {
    let active = true;
    apiGet<JobSites>("/api/job-sites", { timeoutMs: 8_000 })
      .then((data) => {
        if (!active) return;
        setSites(data);
        savedRef.current = data;
      })
      .catch((reason: Error) => {
        if (!active) return;
        setLoadError(reason.message);
      });
    return () => {
      active = false;
    };
  }, []);

  function persist(next: JobSites) {
    intentRef.current = next;
    setSaving(true);
    const job = queueRef.current.then(async () => {
      if (intentRef.current !== next) return;
      try {
        const data = await apiPut<JobSites>("/api/job-sites", {
          boards: next.boards.map((board) => ({ key: board.key, enabled: board.enabled })),
          customSites: next.customSites.map((site) => ({ host: site.host, name: site.name, enabled: site.enabled })),
        });
        savedRef.current = data;
        if (intentRef.current !== next) return;
        setSites(data);
        tellExtension(data.matches);
        router.refresh();
      } catch (reason) {
        if (intentRef.current !== next) return;
        const saved = savedRef.current;
        if (saved) {
          setSites(saved);
          tellExtension(saved.matches);
        }
        toast.error(reason instanceof Error ? reason.message : "Could not save job sites.");
      } finally {
        if (intentRef.current === next) setSaving(false);
      }
    });
    queueRef.current = job.catch(() => undefined);
  }

  function update(next: JobSites, request?: string[]) {
    setSites(next);
    tellExtension(matchesFor(next), request);
    persist(next);
  }

  function toggleBoard(key: WatchBoard, enabled: boolean) {
    if (!sites) return;
    update({ ...sites, boards: sites.boards.map((board) => (board.key === key ? { ...board, enabled } : board)) });
  }

  function toggleSite(host: string, enabled: boolean) {
    if (!sites) return;
    update({
      ...sites,
      customSites: sites.customSites.map((site) => (site.host === host ? { ...site, enabled } : site)),
    });
  }

  function rename(host: string, name: string) {
    setEditing(null);
    if (!sitesRef.current) return;
    const nextName = name.trim();
    const current = sitesRef.current.customSites.find((site) => site.host === host);
    if (!current || !nextName || nextName === current.name) return;
    update({
      ...sitesRef.current,
      customSites: sitesRef.current.customSites.map((site) => (site.host === host ? { ...site, name: nextName } : site)),
    });
  }

  function removeSite(site: CustomRow) {
    if (!sites) return;
    const previous = sites;
    update({ ...sites, customSites: sites.customSites.filter((item) => item.host !== site.host) });
    toast(`${site.name} removed`, {
      action: {
        label: "Undo",
        onClick: () => update(previous),
      },
    });
  }

  function addSite() {
    if (!sites) return;
    const parsed = parseCareerLink(draft);
    if (!parsed) {
      setAddError("Enter a site like careers.example.com.");
      return;
    }
    if (sites.customSites.some((site) => site.host === parsed.host)) {
      setAddError("That site is already on the list.");
      return;
    }
    setAddError(null);
    setDraft("");
    update(
      {
        ...sites,
        customSites: [...sites.customSites, { host: parsed.host, name: parsed.name, enabled: true, ...(parsed.ats ? { ats: parsed.ats } : {}) }],
      },
      [parsed.origin],
    );
  }

  if (!sites) {
    return (
      <div className="flex w-full max-w-2xl flex-col gap-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl tracking-tight">Job sites</h1>
          <p className="text-sm text-muted-foreground">
            Choose where your bots look for job mail and where they&apos;re allowed to fill applications.
          </p>
        </header>
        {loadError ? <p className="text-sm text-destructive">{loadError}</p> : <Skeleton className="h-64 w-full" />}
      </div>
    );
  }

  const canAdd = Boolean(parseCareerLink(draft));

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-3xl tracking-tight">Job sites</h1>
          <p className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground" aria-live="polite">
            {saving ? <Loader2Icon className="size-4 animate-spin" aria-hidden="true" /> : <CheckIcon className="size-4" aria-hidden="true" />}
            {saving ? "Saving…" : "All changes saved"}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          Choose where your bots look for job mail and where they&apos;re allowed to fill applications.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Job boards</CardTitle>
          <CardDescription>Turn on each board you want Daakiya to watch and Harkara to fill.</CardDescription>
          <p className="text-sm text-muted-foreground">
            Turned-off boards are skipped in scheduled checks. You can still ask about them in chat.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {sites.boards.map((board) => (
            <div key={board.key} className="flex items-center justify-between gap-3">
              <p className="min-w-0 font-medium">{board.label}</p>
              <Switch
                role="switch"
                checked={board.enabled}
                aria-label={board.label}
                onCheckedChange={(enabled) => toggleBoard(board.key, enabled)}
              />
            </div>
          ))}
          <Separator />
          <div className="flex flex-col gap-2">
            <p className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground">
              <LockIcon className="size-3.5" aria-hidden="true" />
              ALWAYS SUPPORTED
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ATS_LABELS.map((name) => (
                <Badge key={name} variant="secondary">
                  {name}
                </Badge>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">Company career pages built on these work automatically.</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-1.5">
            <CardTitle>Company sites</CardTitle>
            <CompanySitesInfo />
          </div>
          <CardDescription>
            Optional. Add a company&apos;s own careers page if you apply there often — not Naukri or LinkedIn.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              addSite();
            }}
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                className="min-w-0 flex-1"
                value={draft}
                placeholder="careers.example.com"
                aria-label="Careers page link"
                aria-invalid={Boolean(addError)}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setAddError(null);
                }}
              />
              <Button type="submit" disabled={!canAdd}>
                Add
              </Button>
            </div>
            {addError ? <FieldError>{addError}</FieldError> : null}
          </form>
          {sites.customSites.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyDescription>No company sites yet.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            sites.customSites.map((site) => (
              <div key={site.host} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {editing === site.host ? (
                      <Input
                        aria-label={`Name for ${site.host}`}
                        defaultValue={site.name}
                        autoFocus
                        onBlur={(event) => rename(site.host, event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                          if (event.key === "Escape") {
                            event.currentTarget.value = site.name;
                            event.currentTarget.blur();
                          }
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="truncate rounded-md text-left font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring"
                        onClick={() => setEditing(site.host)}
                      >
                        {site.name}
                      </button>
                    )}
                    {site.ats ? <Badge variant="secondary">{site.ats}</Badge> : null}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">{site.host}</p>
                </div>
                <Switch
                  role="switch"
                  checked={site.enabled}
                  aria-label={site.name}
                  onCheckedChange={(enabled) => toggleSite(site.host, enabled)}
                />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${site.name}`} onClick={() => removeSite(site)}>
                  <XIcon />
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Bots only act on the sites listed here. You always click Submit yourself.
      </p>
    </div>
  );
}

function CompanySitesInfo() {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label="What are company sites?"
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring"
          />
        }
      >
        <InfoIcon className="size-3.5" />
      </DialogTrigger>
      <DialogContent className="gap-4 sm:max-w-sm">
        <DialogHeader className="gap-1.5 pr-8">
          <DialogTitle>Add a company&apos;s careers page</DialogTitle>
          <DialogDescription>Want to apply to one specific company? Paste the link to its careers page.</DialogDescription>
        </DialogHeader>
        <div className="relative rounded-lg bg-accent px-3 py-2.5">
          <div className="flex items-start gap-2 pr-14">
            <Link2Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex flex-col gap-0.5">
              <p className="truncate font-medium">tcs.com/careers</p>
              <p className="text-xs text-muted-foreground">Greenhouse, Lever and Workday links work too</p>
            </div>
          </div>
          <span className="absolute top-2.5 right-2.5 text-[10px] font-medium tracking-wide text-muted-foreground">EXAMPLE</span>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium tracking-wide text-muted-foreground">ONCE ADDED</p>
          <ul className="flex flex-col gap-2.5">
            <li className="flex items-start gap-2.5 text-sm">
              <BotAvatar botId="apply" size={28} quiet />
              <span>
                <span className="font-medium">Harkara</span> applies to jobs on that page for you.
              </span>
            </li>
            <li className="flex items-start gap-2.5 text-sm">
              <BotAvatar botId="mail" size={28} quiet />
              <span>
                <span className="font-medium">Daakiya</span> looks for that company&apos;s replies in your Gmail.
              </span>
            </li>
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium tracking-wide text-muted-foreground">HOW TO ADD</p>
          <ol className="flex flex-col gap-2">
            {[
              "Paste the careers page link",
              <>
                Click <span className="font-medium">Add</span>
              </>,
              "Keep its switch on to start",
            ].map((step, index) => (
              <li key={index} className="flex items-start gap-2.5 text-sm">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <Separator />
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Skip this if you only want jobs from Naukri, LinkedIn, Instahyre or Indeed. They&apos;re already covered.</span>
        </p>
      </DialogContent>
    </Dialog>
  );
}
