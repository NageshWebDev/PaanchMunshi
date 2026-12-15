"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { BotAvatar } from "@/components/bot-avatar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet } from "@/lib/browser";
import {
  BOTS,
  botById,
  botName,
  handoffLabel,
  statusLabel,
  type BotId,
  type BotLive,
  type BotStatus,
} from "@/lib/bots";
import { cn } from "@/lib/utils";

type BoardState = {
  bots: BotLive[];
  loading: boolean;
  error: string | null;
  busyId: BotId | null;
};

const BotBoardContext = createContext<BoardState>({ bots: [], loading: true, error: null, busyId: null });
const SetBotBusyContext = createContext<(id: BotId | null) => void>(() => {});

export function BotBoardProvider({ children }: { children: React.ReactNode }) {
  const [bots, setBots] = useState<BotLive[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<BotId | null>(null);

  useEffect(() => {
    let active = true;
    void apiGet<{ bots: BotLive[] }>("/api/bots/status", { timeoutMs: 12_000 })
      .then((data) => {
        if (active) setBots(data.bots);
      })
      .catch((reason: Error) => {
        if (active) setError(reason.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <SetBotBusyContext.Provider value={setBusyId}>
      <BotBoardContext.Provider value={{ bots, loading, error, busyId }}>{children}</BotBoardContext.Provider>
    </SetBotBusyContext.Provider>
  );
}

export function useBotBusy() {
  return useContext(SetBotBusyContext);
}

export function useBotBoard() {
  return useContext(BotBoardContext);
}

function formatStamp(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function StatusBadge({ status }: { status: BotStatus }) {
  const variant =
    status === "needs-you" ? "destructive" : status === "working" ? "default" : status === "sleeping" ? "secondary" : "outline";
  return <Badge variant={variant}>{statusLabel(status)}</Badge>;
}

function nextLine(botId: BotId, live: BotLive | undefined) {
  const config = botById(botId);
  if (botId === "mail") {
    return live?.nextRunLabel ? `Next mail check · ${live.nextRunLabel}` : "Next mail check · not scheduled";
  }
  if (config?.comingSoon) return "Coming soon";
  if (live?.nextRunLabel) return `Next run · ${live.nextRunLabel}`;
  return "Runs when you ask";
}

export function CrewGrid() {
  const { bots, loading } = useBotBoard();
  if (loading && bots.length === 0) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {BOTS.map((bot) => (
          <Skeleton key={bot.id} className="h-56 w-full" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {BOTS.map((bot) => {
        const live = bots.find((row) => row.id === bot.id);
        const status = live?.status ?? "idle";
        return (
          <Card key={bot.id} className="h-full" style={{ overflow: "visible" }}>
            <CardHeader>
              <div className="flex items-start gap-3">
                <BotAvatar botId={bot.id} size={64} status={status} />
                <div className="flex min-w-0 flex-col gap-1">
                  <CardTitle>
                    {bot.name} · {bot.role}
                  </CardTitle>
                  <StatusBadge status={status} />
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3">
              <p className="line-clamp-2 text-sm">
                {live?.lastAction
                  ? `${live.lastAction.text} · ${formatStamp(live.lastAction.at)}`
                  : "No activity yet"}
              </p>
              <p className="text-xs text-muted-foreground">{nextLine(bot.id, live)}</p>
              <Link href={bot.href} className={cn(buttonVariants(), "mt-auto w-full sm:w-fit")}>
                {bot.actionLabel}
              </Link>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function HandoffLine({
  sourceBot,
  targetBot,
  type,
}: {
  sourceBot: string;
  targetBot: string;
  type: string;
}) {
  const target = targetBot || "desk";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <BotAvatar botId={sourceBot} size={28} status="idle" />
      <p className="min-w-0 text-sm">
        {botName(sourceBot)} → {target === "desk" ? "the crew" : botName(target)}: {handoffLabel(type)}
      </p>
      {target !== "desk" ? <BotAvatar botId={target} size={28} status="idle" /> : null}
    </div>
  );
}

export function BotMasthead({ botId }: { botId: BotId }) {
  const { bots, loading } = useBotBoard();
  const config = botById(botId);
  const live = bots.find((row) => row.id === botId);
  if (!config) return null;
  if (loading && !live) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  const status = live?.status ?? "idle";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <BotAvatar botId={botId} size={80} status={status} />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl tracking-tight">
              {config.name} · {config.role}
            </h1>
            <StatusBadge status={status} />
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">{config.intro}</p>
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>Recent events and tasks for {config.name}.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!live || live.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            live.activity.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-0.5 border-b pb-2 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
              >
                <p className="text-sm">{item.text}</p>
                <p className="shrink-0 text-xs text-muted-foreground">{formatStamp(item.at)}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
