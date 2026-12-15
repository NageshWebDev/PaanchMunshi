"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/me-provider";
import { apiGet, apiPost } from "@/lib/browser";
import { APPLY_CREDIT_COST } from "@/lib/plans";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

export type ApplyJobView = {
  id: string;
  url: string;
  company: string;
  role: string;
  state: string;
  reason: string;
  question: string;
  options: string[];
};

export type ApplyBatchView = {
  id: string;
  status: string;
  size: number;
  note: string;
  counts: { applied: number; needsYou: number; skipped: number; blocked: number; active: number; total: number };
  jobs: ApplyJobView[];
};

function focusJob(url: string) {
  window.dispatchEvent(new CustomEvent("pm-focus-job", { detail: { url } }));
}

function label(job: ApplyJobView) {
  if (job.role && job.company) return `${job.role} @ ${job.company}`;
  return job.url;
}

export function ApplyLive({ onError }: { onError: (text: string) => void }) {
  const me = useMe();
  const [batch, setBatch] = useState<ApplyBatchView | null>(null);
  const [urls, setUrls] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function pull() {
      try {
        const data = await apiGet<{ batch: ApplyBatchView | null }>("/api/apply/batches");
        if (active) setBatch(data.batch);
      } catch {
        // The panel stays quiet when the desk cannot refresh.
      }
    }
    void pull();
    const timer = window.setInterval(() => void pull(), 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const active = batch?.counts.active ?? 0;
  const doneCount = batch ? batch.counts.total - batch.counts.active : 0;
  const canStart = me.credits.left >= APPLY_CREDIT_COST;

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl bg-card p-3 text-sm ring-1 ring-foreground/10">
      <p className="text-foreground/70">Keep your laptop open and Chrome running while Harkara applies. A confirmed apply costs {APPLY_CREDIT_COST} credits.</p>
      {batch && batch.status === "running" && active > 0 ? (
        <p className="font-medium">Harkara is applying ({Math.min(doneCount + 1, batch.counts.total)} of {batch.counts.total})</p>
      ) : null}
      {batch ? (
        <ul className="flex flex-col gap-2">
          {batch.jobs.map((job) => (
            <li key={job.id} className="flex flex-col gap-2 rounded-lg bg-background px-2 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {label(job)}
                  <span className="text-foreground/70"> · {job.state.replaceAll("_", " ")}{job.reason ? ` (${job.reason})` : ""}</span>
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => focusJob(job.url)}>
                  {job.state === "blocked" ? "Open tab" : "View"}
                </Button>
              </div>
              {job.state === "needs_you" ? (
                <QuestionForm
                  job={job}
                  onSaved={setBatch}
                  onError={onError}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {batch && batch.status === "done" ? (
        <p>
          Applied {batch.counts.applied}. Needs you {batch.counts.needsYou}. Skipped {batch.counts.skipped}. Blocked {batch.counts.blocked}.
        </p>
      ) : null}
      {canStart ? (
        <>
          <Textarea
            value={urls}
            onChange={(event) => setUrls(event.target.value)}
            placeholder="Paste up to 10 Naukri job links"
            rows={4}
          />
          <Button
            type="button"
            disabled={busy || !urls.trim()}
            onClick={() => {
              setBusy(true);
              const list = urls.split(/\s+/).map((item) => item.trim()).filter(Boolean);
              apiPost<{ batch: ApplyBatchView }>("/api/apply/batches", { urls: list })
                .then((data) => {
                  setBatch(data.batch);
                  setUrls("");
                })
                .catch((error: Error) => onError(error.message))
                .finally(() => setBusy(false));
            }}
          >
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Start batch
          </Button>
        </>
      ) : null}
    </div>
  );
}

function QuestionForm({
  job,
  onSaved,
  onError,
}: {
  job: ApplyJobView;
  onSaved: (batch: ApplyBatchView) => void;
  onError: (text: string) => void;
}) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        apiPost<{ batch: ApplyBatchView }>(`/api/apply/jobs/${job.id}/answer`, { answer })
          .then((data) => onSaved(data.batch))
          .catch((error: Error) => onError(error.message))
          .finally(() => setBusy(false));
      }}
    >
      <p>{job.question}</p>
      {job.options.length > 0 ? <p className="text-foreground/70">{job.options.join(" · ")}</p> : null}
      <Input value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Your answer" required />
      <Button type="submit" size="sm" disabled={busy || !answer.trim()}>
        {busy ? <Spinner data-icon="inline-start" /> : null}
        Save and resume
      </Button>
    </form>
  );
}
