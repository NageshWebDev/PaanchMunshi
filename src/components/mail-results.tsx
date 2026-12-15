"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { MailDetail, MailItem, MailResults } from "@/lib/mail-results";
import { mailResultsSummary } from "@/lib/mail-results";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { StatusProposalCard, type ProposalView } from "@/components/status-proposal-card";
import { apiGet } from "@/lib/browser";

const TYPE_LABEL = {
  applied: "Applied",
  invite: "Invite",
  alert: "Job alert",
  product: "Product",
  task: "Task",
  auto_reply: "Auto-reply",
} as const;

function OpenInGmail({ href }: { href: string }) {
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={150}
        render={
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            aria-label="Open in Gmail"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground ring-1 ring-foreground/15 hover:bg-accent"
          />
        }
      >
        <ExternalLink className="size-3.5" />
      </HoverCardTrigger>
      <HoverCardContent side="bottom" align="end" className="w-fit px-2.5 py-1 text-xs font-medium">
        Open in Gmail
      </HoverCardContent>
    </HoverCard>
  );
}

function TypeMark({ type }: { type: MailItem["type"] }) {
  if (type === "applied") {
    return <span className="shrink-0 text-xs font-medium text-success">{TYPE_LABEL.applied}</span>;
  }
  return (
    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{TYPE_LABEL[type]}</span>
  );
}

function MailResultRow({
  item,
  proposal,
  onResolved,
}: {
  item: MailItem;
  proposal?: ProposalView;
  onResolved: () => void;
}) {
  const fromLine = [item.from, item.date].filter(Boolean).join(" · ");
  const meta = fromLine || [item.company, item.city, item.platform, item.date].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-foreground/10">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-5">{item.title}</p>
          {meta ? <p className="truncate text-xs text-muted-foreground">{meta}</p> : null}
        </div>
        <TypeMark type={item.type} />
        {item.gmailUrl ? <OpenInGmail href={item.gmailUrl} /> : null}
      </div>
      {proposal ? (
        <StatusProposalCard
          proposal={proposal}
          onDone={onResolved}
          onError={() => {
            /* toast optional; keep short */
          }}
        />
      ) : null}
    </div>
  );
}

export function MailResultsView({ results }: { results: MailResults }) {
  const company = Boolean(results.query.companies?.length);
  const summary = company || results.counts.exact > 0 ? mailResultsSummary(results) : results.emptyHint || mailResultsSummary(results);
  const relatedLabel = results.related.some((item) => item.type === "product") ? "Product" : "Related";
  const mailIds = useMemo(
    () => [...results.exact, ...results.related].map((item) => item.id),
    [results.exact, results.related],
  );
  const [proposals, setProposals] = useState<ProposalView[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    if (!mailIds.length) {
      setProposals([]);
      return;
    }
    void apiGet<{ proposals: ProposalView[] }>("/api/proposals")
      .then((data) => {
        if (!active) return;
        const matched = data.proposals.filter((task) => {
          if (task.type === "status_proposal_group") {
            return task.payload.items?.some((item) => item.mailId && mailIds.includes(item.mailId));
          }
          return Boolean(task.payload.mailId && mailIds.includes(task.payload.mailId));
        });
        setProposals(matched);
      })
      .catch(() => {
        if (active) setProposals([]);
      });
    return () => {
      active = false;
    };
  }, [mailIds, tick]);

  function proposalFor(mailId: string) {
    for (const task of proposals) {
      if (task.type === "status_proposal_group" && task.payload.items?.length) {
        const item = task.payload.items.find((row) => row.mailId === mailId);
        if (!item) continue;
        return {
          ...task,
          title: item.title || task.title,
          detail: item.detail || task.detail,
          payload: { ...item, items: undefined },
        } satisfies ProposalView;
      }
      if (task.payload.mailId === mailId) return task;
    }
    return undefined;
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="w-fit max-w-full rounded-2xl rounded-bl-md bg-card px-3 py-2 text-sm ring-1 ring-foreground/10">
        <p className="leading-6">{summary}</p>
      </div>
      {results.exact.map((item) => (
        <MailResultRow key={item.id} item={item} proposal={proposalFor(item.id)} onResolved={() => setTick((n) => n + 1)} />
      ))}
      {results.related.length ? <p className="px-1 pt-1 text-xs text-muted-foreground">{relatedLabel}</p> : null}
      {results.related.map((item) => (
        <MailResultRow key={item.id} item={item} proposal={proposalFor(item.id)} onResolved={() => setTick((n) => n + 1)} />
      ))}
      {results.cta ? <p className="px-1 text-sm text-foreground/70">{results.cta}</p> : null}
    </div>
  );
}

export function MailDetailView({ detail }: { detail: MailDetail }) {
  const meta = [detail.from, detail.date].filter(Boolean).join(" · ");
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="w-fit max-w-full rounded-2xl rounded-bl-md bg-card px-3 py-2 text-sm ring-1 ring-foreground/10">
        <p className="leading-6">{detail.line}</p>
      </div>
      <div className="flex items-start gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-foreground/10">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-5">{detail.subject}</p>
          {meta ? <p className="truncate text-xs text-muted-foreground">{meta}</p> : null}
          {detail.excerpt ? <p className="mt-1 text-xs leading-5 text-foreground/70">{detail.excerpt}</p> : null}
        </div>
        <OpenInGmail href={detail.gmailUrl} />
      </div>
    </div>
  );
}
