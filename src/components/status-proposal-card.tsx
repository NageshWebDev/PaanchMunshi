"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { apiPost } from "@/lib/browser";
import { proposalNoLabel } from "@/lib/status-proposal-copy";

export type ProposalView = {
  id: string;
  type: string;
  title: string;
  detail: string;
  payload: {
    applicationId?: string;
    candidateIds?: string[];
    company?: string;
    role?: string;
    proposedStatus?: string;
    mailId?: string;
    mailDate?: string;
    from?: string;
    subject?: string;
    mode?: "add" | "update" | "reopen" | "pick";
    confidence?: number;
    label?: string;
    items?: Array<{
      title?: string;
      detail?: string;
      applicationId?: string;
      candidateIds?: string[];
      company?: string;
      role?: string;
      proposedStatus?: string;
      mailId?: string;
      mailDate?: string;
      from?: string;
      subject?: string;
      mode?: "add" | "update" | "reopen" | "pick";
      confidence?: number;
      label?: string;
    }>;
  };
};

function formatWhen(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function SingleProposal({
  taskId,
  title,
  detail,
  payload,
  candidates,
  mailId,
  onDone,
  onError,
}: {
  taskId: string;
  title: string;
  detail: string;
  payload: ProposalView["payload"];
  candidates?: Array<{ id: string; label: string }>;
  mailId?: string;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(payload.applicationId || "");
  const needsPick = Boolean(payload.candidateIds && payload.candidateIds.length > 1) || payload.mode === "pick";
  const noLabel = proposalNoLabel({
    proposedStatus: payload.proposedStatus,
    mode: payload.mode,
  });
  const meta = [payload.from, formatWhen(payload.mailDate)].filter(Boolean).join(" · ");

  async function resolve(decision: "yes" | "no") {
    if (decision === "yes" && needsPick && !picked) {
      onError("Pick which application this is for.");
      return;
    }
    setBusy(true);
    try {
      const result = await apiPost<{ message?: string }>("/api/proposals/resolve", {
        taskId,
        decision,
        applicationId: decision === "yes" ? picked || payload.applicationId : undefined,
        mailId: mailId || payload.mailId,
      });
      if (result.message) onError(result.message);
      onDone();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not resolve.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-card px-3 py-2.5 text-sm ring-1 ring-foreground/10">
      <p className="font-medium leading-5">{title}</p>
      {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
      {detail && detail !== meta ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
      {needsPick && candidates?.length ? (
        <div className="flex flex-col gap-1">
          {candidates.map((row) => (
            <label key={row.id} className="flex items-center gap-2 text-xs">
              <input
                type="radio"
                name={`pick-${taskId}-${mailId || payload.mailId}`}
                checked={picked === row.id}
                onChange={() => setPicked(row.id)}
              />
              {row.label}
            </label>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void resolve("yes")}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          Yes
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resolve("no")}>
          {noLabel}
        </Button>
      </div>
    </div>
  );
}

export function StatusProposalCard({
  proposal,
  candidatesById,
  onDone,
  onError,
}: {
  proposal: ProposalView;
  candidatesById?: Record<string, { id: string; label: string }>;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (proposal.type === "status_proposal_group" && proposal.payload.items?.length) {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-card px-3 py-2.5 text-sm ring-1 ring-foreground/10">
        <button type="button" className="text-left font-medium" onClick={() => setExpanded((value) => !value)}>
          {proposal.title}
        </button>
        <p className="text-xs text-muted-foreground">{expanded ? "Confirm each change below." : "Expand to review each one."}</p>
        {expanded
          ? proposal.payload.items.map((item) => (
              <SingleProposal
                key={item.mailId}
                taskId={proposal.id}
                title={item.title || proposalTitleFallback(item)}
                detail={item.detail || ""}
                payload={item}
                mailId={item.mailId}
                candidates={(item.candidateIds || []).map((id) => candidatesById?.[id] || { id, label: id })}
                onDone={onDone}
                onError={onError}
              />
            ))
          : null}
      </div>
    );
  }

  return (
    <SingleProposal
      taskId={proposal.id}
      title={proposal.title}
      detail={proposal.detail}
      payload={proposal.payload}
      candidates={(proposal.payload.candidateIds || []).map((id) => candidatesById?.[id] || { id, label: id })}
      onDone={onDone}
      onError={onError}
    />
  );
}

function proposalTitleFallback(item: NonNullable<ProposalView["payload"]["items"]>[number]) {
  const who = `${item.company || "Company"} · ${item.role || "role"}`;
  if (item.mode === "add") return `Add ${who} as ${String(item.proposedStatus || "").replaceAll("_", " ")}?`;
  if (item.proposedStatus === "rejected") return `Mark ${who} as rejected?`;
  return `Mark ${who} as ${String(item.proposedStatus || "").replaceAll("_", " ")}?`;
}
