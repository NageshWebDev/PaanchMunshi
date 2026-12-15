"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { PageHeader } from "@/components/desk-shell";
import { StatusProposalCard, type ProposalView } from "@/components/status-proposal-card";
import { UpgradeAlert } from "@/components/upgrade-alert";
import { ChoiceSelect } from "@/components/choice-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiGet, apiPatch, apiPost, apiPut } from "@/lib/browser";
import { APPLICATION_STATUSES, PLATFORMS } from "@/lib/plans";

type Application = {
  id: string;
  company: string;
  role: string;
  platform: string;
  link: string;
  dateApplied: string;
  status: string;
  notes: string;
  source: string;
};

export default function TrackerPage() {
  const [rows, setRows] = useState<Application[] | null>(null);
  const [proposals, setProposals] = useState<ProposalView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [form, setForm] = useState({
    company: "",
    role: "",
    platform: "linkedin",
    link: "",
    notes: "",
  });

  const candidatesById = useMemo(() => {
    const map: Record<string, { id: string; label: string }> = {};
    for (const row of rows ?? []) {
      map[row.id] = { id: row.id, label: `${row.company} · ${row.role} (${row.status.replaceAll("_", " ")})` };
    }
    return map;
  }, [rows]);

  async function load() {
    const [apps, openProposals] = await Promise.all([
      apiGet<{ applications: Application[] }>("/api/applications", { timeoutMs: 12_000 }),
      apiGet<{ proposals: ProposalView[] }>("/api/proposals", { timeoutMs: 12_000 }),
    ]);
    setRows(apps.applications);
    setProposals(openProposals.proposals);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    void load()
      .catch((reason: Error) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tracker" description="The full ledger. Chat with Munim when you want to add or ask about an application." />
      <Link href="/desk?bot=tracker" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        Back to Munim
      </Link>
      <UpgradeAlert message={error} />
      {proposals.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Needs your OK</h2>
          {proposals.map((proposal) => (
            <StatusProposalCard
              key={proposal.id}
              proposal={proposal}
              candidatesById={candidatesById}
              onDone={() => void load().catch((reason: Error) => setError(reason.message))}
              onError={(message) => {
                setError(message);
                toast.message(message);
              }}
            />
          ))}
        </section>
      ) : null}
      {rows === null && !error ? <p className="text-sm">Loading applications…</p> : null}
      {rows === null && error ? (
        <Button type="button" variant="outline" onClick={() => void load().catch((reason: Error) => setError(reason.message))}>
          Try again
        </Button>
      ) : null}
      {rows && rows.length === 0 ? <p className="text-sm">No applications yet.</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setOpen(true)}>
          Add application
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            apiPost<{ created: number }>("/api/tracker")
              .then(async (result) => {
                toast.success(`${result.created} follow-ups opened`);
              })
              .catch((reason: Error) => setError(reason.message))
              .finally(() => setBusy(false));
          }}
        >
          {busy ? <Spinner data-icon="inline-start" /> : null}
          Refresh follow-ups
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setError(null);
            apiPut<{ summary: string }>("/api/tracker")
              .then((result) => {
                setSummary(result.summary);
                toast.success("Weekly summary ready");
              })
              .catch((reason: Error) => setError(reason.message));
          }}
        >
          Weekly summary
        </Button>
      </div>
      {summary ? <p className="text-sm whitespace-pre-wrap">{summary}</p> : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Role</TableHead>
            <TableHead>Company</TableHead>
            <TableHead>Platform</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Source</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(rows ?? []).map((row) => (
            <TableRow key={row.id} id={`app-${row.id}`} className="scroll-mt-24">
              <TableCell>
                <div className="flex flex-col">
                  <span>{row.role}</span>
                  {row.link ? (
                    <a className="text-xs underline" href={row.link} target="_blank" rel="noreferrer">
                      Opening
                    </a>
                  ) : null}
                </div>
              </TableCell>
              <TableCell>{row.company}</TableCell>
              <TableCell>
                <Badge variant="secondary">{row.platform}</Badge>
              </TableCell>
              <TableCell>
                <ChoiceSelect
                  value={row.status}
                  onValueChange={(status) => {
                    apiPatch(`/api/applications/${row.id}`, { status })
                      .then(() =>
                        setRows((current) =>
                          (current ?? []).map((item) => (item.id === row.id ? { ...item, status } : item)),
                        ),
                      )
                      .catch((reason: Error) => setError(reason.message));
                  }}
                  options={APPLICATION_STATUSES.map((status) => ({
                    value: status,
                    label: status.replaceAll("_", " "),
                  }))}
                />
              </TableCell>
              <TableCell>{row.source}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add application</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="company">Company</FieldLabel>
              <Input id="company" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="role">Role</FieldLabel>
              <Input id="role" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel>Platform</FieldLabel>
              <ChoiceSelect
                value={form.platform}
                onValueChange={(platform) => setForm({ ...form, platform })}
                options={PLATFORMS.map((platform) => ({ value: platform, label: platform }))}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="link">Link</FieldLabel>
              <Input id="link" value={form.link} onChange={(event) => setForm({ ...form, link: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="notes">Notes</FieldLabel>
              <Textarea id="notes" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => {
                apiPost("/api/applications", { ...form, status: "applied" })
                  .then(async () => {
                    setOpen(false);
                    await load();
                    toast.success("Application logged");
                  })
                  .catch((reason: Error) => {
                    if (reason instanceof ApiError) setError(reason.message);
                    else setError(reason.message);
                  });
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
