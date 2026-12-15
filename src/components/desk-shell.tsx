"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { InfoIcon } from "lucide-react";
import { createContext, Suspense, useContext } from "react";
import { BotAvatar } from "@/components/bot-avatar";
import { BotBoardProvider, useBotBoard } from "@/components/bot-board";
import { MeProvider } from "@/components/me-provider";
import { SidebarFooter } from "@/components/sidebar-footer";
import { Badge } from "@/components/ui/badge";
import { APP_NAME } from "@/lib/brand";
import { BOT_IDS, BOTS, type BotId } from "@/lib/bots";
import type { Me } from "@/lib/me-view";
import { homeAfterSetup } from "@/lib/setup-steps";
import { cn } from "@/lib/utils";

const PANCHAYAT_FACES = [
  { id: "apply", left: 22, top: 2, z: 1 },
  { id: "interview", left: 0, top: 20, z: 2 },
  { id: "resume", left: 12, top: 0, z: 3 },
  { id: "mail", left: 0, top: 6, z: 4 },
  { id: "tracker", left: 20, top: 20, z: 5 },
] as const;

function PanchayatMark() {
  return (
    <span className="relative size-12 shrink-0" aria-hidden>
      {PANCHAYAT_FACES.map((face) => (
        <span key={face.id} className="absolute" style={{ left: face.left, top: face.top, zIndex: face.z }}>
          <BotAvatar botId={face.id} size={26} quiet />
        </span>
      ))}
    </span>
  );
}

const ReturnHome = createContext(homeAfterSetup());

export function DeskShell({ me, children }: { me: Me; children: React.ReactNode }) {
  return (
    <MeProvider me={me}>
      <BotBoardProvider>
        <ReturnHome.Provider value={homeAfterSetup()}>
          <DeskFrame>{children}</DeskFrame>
        </ReturnHome.Provider>
      </BotBoardProvider>
    </MeProvider>
  );
}

function CrewNav() {
  const pathname = usePathname();
  const params = useSearchParams();
  const { bots, busyId } = useBotBoard();
  const rawBot = params.get("bot");
  const activeBot = rawBot && BOT_IDS.includes(rawBot as BotId) ? (rawBot as BotId) : null;
  const chat = pathname === "/desk" && activeBot !== null;

  return (
    <nav aria-label="Crew" className="flex gap-1 md:flex-col">
      {BOTS.map((bot) => {
        const live = bots.find((row) => row.id === bot.id);
        const active = chat && activeBot === bot.id && !bot.comingSoon;
        if (bot.comingSoon) {
          return (
            <div key={bot.id} className="flex min-w-44 items-center gap-2 rounded-lg px-2 py-2 text-left" aria-disabled="true">
              <BotAvatar botId={bot.id} size={48} status="idle" />
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-medium">{bot.name}</span>
                <span className="block truncate text-sm text-foreground/70">{bot.role}</span>
              </span>
              <Badge variant="secondary" className="bg-background">Coming soon</Badge>
            </div>
          );
        }
        const href = `/desk?bot=${bot.id}`;
        const className = cn(
          "flex min-w-44 items-center gap-2 rounded-lg px-2 py-2 text-sm",
          active ? "bg-background text-foreground shadow-sm" : "text-foreground hover:bg-background",
        );
        return (
          <Link key={bot.id} href={href} aria-current={active ? "page" : undefined} className={className}>
            <BotAvatar botId={bot.id} size={48} status={busyId === bot.id ? "working" : (live?.status ?? "idle")} />
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate font-medium">{bot.name}</span>
              <span className="block truncate text-sm text-foreground/70">{bot.role}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function DeskFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="flex h-screen min-h-0 flex-col bg-background md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b bg-accent md:h-screen md:w-64 md:border-r md:border-b-0">
        <div className="flex items-center gap-3 overflow-x-auto px-3 py-3 md:min-h-0 md:flex-1 md:flex-col md:items-stretch md:overflow-y-auto">
          <div className="flex items-center gap-1 px-2">
            <Link href="/" className="min-w-0 flex-1 truncate font-heading text-xl tracking-tight">
              {APP_NAME}
            </Link>
            <Link
              href="/desk/greeting"
              aria-label="Talk to munshis"
              aria-current={pathname === "/desk/greeting" ? "page" : undefined}
              className={cn(
                "inline-flex size-8 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring",
                pathname === "/desk/greeting" ? "bg-background text-foreground" : "text-foreground/70 hover:bg-background hover:text-foreground",
              )}
            >
              <InfoIcon className="size-4" />
            </Link>
          </div>
          <Suspense fallback={null}>
            <CrewNav />
          </Suspense>
          <nav aria-label="Activity log" className="md:mt-2 md:border-t md:pt-2">
            <Link
              href="/desk/roznamcha"
              aria-current={pathname === "/desk/roznamcha" ? "page" : undefined}
              className={cn(
                "flex min-w-44 items-center gap-2 rounded-lg px-2 py-2 text-sm",
                pathname === "/desk/roznamcha" ? "bg-background text-foreground ring-1 ring-primary" : "text-foreground hover:bg-background",
              )}
            >
              <PanchayatMark />
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate font-medium">Activity log</span>
                <span className="block truncate text-sm text-foreground/70">What they finished</span>
              </span>
            </Link>
          </nav>
        </div>
        <SidebarFooter />
      </aside>
      <Suspense fallback={<DeskColumn chat={false}>{children}</DeskColumn>}>
        <DeskChatColumn>{children}</DeskChatColumn>
      </Suspense>
    </div>
  );
}

function DeskChatColumn({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const rawBot = params.get("bot");
  const chat = pathname === "/desk" && Boolean(rawBot && BOT_IDS.includes(rawBot as BotId));
  return <DeskColumn chat={chat}>{children}</DeskColumn>;
}

function DeskColumn({ chat, children }: { chat: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", chat ? "overflow-hidden" : "overflow-y-auto")}>
      <div className={cn("flex min-h-0 flex-1 flex-col", chat ? "overflow-hidden" : "mx-auto w-full max-w-5xl gap-6 px-4 pt-6 pb-16 md:px-8")}>
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, description, back = false }: { title: string; description: string; back?: boolean }) {
  const home = useContext(ReturnHome);
  return (
    <div className="flex flex-col gap-2">
      {back ? (
        <Link href={home.href} className="w-fit text-sm text-foreground/70 hover:text-foreground">
          {home.label}
        </Link>
      ) : null}
      <h1 className="text-3xl tracking-tight">{title}</h1>
      <p className="max-w-2xl text-sm text-foreground/70">{description}</p>
    </div>
  );
}
