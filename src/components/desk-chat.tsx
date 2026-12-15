"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUpRight, Bell, Check, Copy, FileText, List, Mail, PenLine, Scissors, Search, SendHorizontal, Sparkles, Zap } from "lucide-react";
import { ApplyLive } from "@/components/apply-live";
import { BotAvatar } from "@/components/bot-avatar";
import { useBotBusy } from "@/components/bot-board";
import { MailDetailView, MailResultsView } from "@/components/mail-results";
import { useMe, useSetCredits } from "@/components/me-provider";
import { connectGmail } from "@/lib/connect-gmail";
import { ApiError, apiGet, apiPost } from "@/lib/browser";
import { botById, type BotId } from "@/lib/bots";
import { composerBlocked, creditShortfall, turnCost } from "@/lib/credit-gate";
import { crewById, crewHandoff, crewIntro, type CrewHandoff } from "@/lib/crew";
import { DRAFT_NEEDS_NAME, daakiyaDrafts, daakiyaIntent, isDaakiyaCapabilitiesAsk } from "@/lib/daakiya-chat";
import { fetchDaakiyaChat } from "@/lib/daakiya-chat-client";
import { cleanSubject, isBulkApplyDigest, platformLabel, roleAtCompany } from "@/lib/mail-query";
import { mailDetailSchema, mailResultsSchema, mailResultsSummary, type MailDetail, type MailResults } from "@/lib/mail-results";
import { formatReset, planTier } from "@/lib/me-view";
import { APPLY_CREDIT_COST, CREDIT_COSTS, TASK_CREDITS } from "@/lib/plans";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

type Draft = { id: string; to: string; subject: string; body: string; status: string; warning: string };
type DigestItem = {
  messageId: string;
  subject: string;
  from: string;
  label: string;
  company: string | null;
  role: string | null;
  summary: string;
  place?: string | null;
  platform?: string;
  date?: string;
  relevance?: "exact" | "related";
};
type Digest = { id: string; summary: string; items: DigestItem[]; createdAt: string; mailResults?: MailResults };
type ResumeResult = {
  headline: string;
  summary: string;
  experience: { company: string; title: string; bullets: string[] }[];
  missingSkills: string[];
  flaggedClaims: { claim: string; reason: string }[];
};
type Application = { id: string; company: string; role: string; status: string };

type Card =
  | { type: "drafts"; drafts: Draft[] }
  | { type: "digest"; digest: Digest | null }
  | { type: "resume-form" }
  | { type: "resume"; id: string; result: ResumeResult }
  | { type: "apply"; token: string | null }
  | { type: "apps"; rows: Application[] }
  | { type: "add-app" };

type Msg = {
  id: string;
  role: "user" | "assistant";
  text: string;
  kind?: "text" | "mail_results" | "mail_detail" | "drafts" | "needs_you" | "handoff" | "capabilities";
  mailResults?: MailResults;
  mailDetail?: MailDetail;
  handoff?: CrewHandoff;
  card?: Card;
};

const MAIL_BLANK = [
  { icon: Sparkles, text: "What can you do for me?" },
  { icon: Mail, text: "What will you read in my Gmail?" },
  { icon: SendHorizontal, text: "Will you send emails without asking me?" },
] as const;

const MAIL_MORE = "How much does a check cost in credits?";

const TRACKER_BLANK = [
  { icon: Sparkles, text: "What can you do for me?" },
  { icon: List, text: "Show my applications" },
  { icon: PenLine, text: "Log an application" },
] as const;

const TRACKER_MORE = "Any follow-ups waiting?";

const STARTERS: Record<Exclude<BotId, "interview">, string[]> = {
  mail: MAIL_BLANK.map((item) => item.text),
  resume: ["Tailor my resume to a job", "Show my last tailored resume", "What does tailoring cost?"],
  apply: ["Apply to Naukri jobs", "Create an extension token", "How does a batch work?"],
  tracker: TRACKER_BLANK.map((item) => item.text),
};

const CAN_ICON = {
  mail: Mail,
  search: Search,
  pen: PenLine,
  scissors: Scissors,
  file: FileText,
  spark: Sparkles,
  bolt: Zap,
  list: List,
  bell: Bell,
} as const;

const PLACEHOLDER: Record<Exclude<BotId, "interview">, string> = {
  mail: "Ask Daakiya about job mail",
  resume: "Ask Darzi to tailor a resume",
  apply: "Ask Harkara about filling a form",
  tracker: "Ask Munim about your applications",
};

function threadKey(bot: BotId) {
  return `pm-thread-${bot}`;
}

function readThread(bot: BotId): Msg[] {
  try {
    const raw = sessionStorage.getItem(threadKey(bot));
    return raw ? (JSON.parse(raw) as Msg[]) : [];
  } catch {
    return [];
  }
}

function writeThread(bot: BotId, messages: Msg[]) {
  sessionStorage.setItem(threadKey(bot), JSON.stringify(messages.slice(-40)));
}

const EMPTY_THREAD: Msg[] = [];
const threadListeners = new Set<() => void>();
const threadCache = new Map<BotId, Msg[]>();

function getThread(bot: BotId) {
  const cached = threadCache.get(bot);
  if (cached) return cached;
  const loaded = readThread(bot);
  threadCache.set(bot, loaded);
  return loaded;
}

function setThread(bot: BotId, messages: Msg[]) {
  const next = messages.slice(-40);
  threadCache.set(bot, next);
  writeThread(bot, next);
  for (const listener of threadListeners) listener();
}

function useThread(bot: BotId) {
  return useSyncExternalStore(
    (listener) => {
      threadListeners.add(listener);
      return () => threadListeners.delete(listener);
    },
    () => getThread(bot),
    () => EMPTY_THREAD,
  );
}

const THREAD_LOAD_MS = 4_000;
let threadHoldDone = false;

/** False until the client has restored the thread and held the bot loading beat (once per full page load). */
function useThreadReady() {
  const onClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [ready, setReady] = useState(threadHoldDone);

  useEffect(() => {
    if (!onClient) return;
    if (threadHoldDone) {
      setReady(true);
      return;
    }
    const timer = window.setTimeout(() => {
      threadHoldDone = true;
      setReady(true);
    }, THREAD_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [onClient]);

  return ready;
}

function uid() {
  return crypto.randomUUID();
}

export function DeskChat({ bot }: { bot: BotId }) {
  const config = botById(bot);
  const me = useMe();
  const setCredits = useSetCredits();
  const threadReady = useThreadReady();
  const messages = useThread(bot);
  const setBotBusy = useBotBusy();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [gmailConnected, setGmailConnected] = useState<boolean | null>(null);
  const [deskError, setDeskError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const live = bot !== "interview";
  const blocked = bot !== "interview" && composerBlocked(me.credits.left, bot);

  useEffect(() => {
    setAboutOpen(false);
  }, [bot]);

  useEffect(() => {
    if (bot === "interview") return;
    setBotBusy(busy ? bot : null);
    return () => setBotBusy(null);
  }, [bot, busy, setBotBusy]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // Scroll only the thread pane — scrollIntoView was dragging the whole page.
    list.scrollTop = list.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    let active = true;
    async function pull() {
      try {
        const data = await apiGet<{
          user: { gmailConnected: boolean; credits: number; allowance: number; resetAt: string; plan: string };
        }>("/api/desk", { timeoutMs: 12_000 });
        if (!active) return;
        setGmailConnected(data.user.gmailConnected);
        setDeskError(null);
        setCredits(
          { left: data.user.credits, allowance: data.user.allowance, resetsAt: data.user.resetAt },
          planTier(data.user.plan),
        );
      } catch {
        if (active) setDeskError("Could not load this chat. Try again.");
      }
    }
    void pull();
    const timer = window.setInterval(() => void pull(), 20_000);
    function onFocus() {
      if (document.visibilityState === "visible") void pull();
    }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [setCredits]);

  if (!config || !live) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-xl bg-muted px-4 py-3 text-sm ring-1 ring-foreground/10">
          Ustaad’s interview prep is coming soon. Daakiya, Darzi, Harkara, and Munim are ready in the rail.
        </div>
      </div>
    );
  }

  async function reply(text: string) {
    const asked = bot as Exclude<BotId, "interview">;
    const cost = turnCost(asked, text);
    const user: Msg = { id: uid(), role: "user", text };
    setThread(asked, [...getThread(asked), user]);
    if (cost > 0 && me.credits.left < cost) {
      setThread(asked, [...getThread(asked), { id: uid(), role: "assistant", text: creditShortfall(cost, me.credits.left) }]);
      return;
    }
    const previousReply = [...getThread(asked)].reverse().find((item) => item.role === "assistant")?.text ?? "";
    setBusy(true);
    setLoadingStatus(null);
    try {
    const next = await runTurn(asked, text, gmailConnected, previousReply, setLoadingStatus);
    if (typeof next.credits === "number") {
      setCredits({ left: next.credits, allowance: me.credits.allowance, resetsAt: me.credits.resetsAt });
    }
    const { credits: _credits, ...message } = next;
    setThread(asked, [...getThread(asked), { id: uid(), role: "assistant", ...message }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong.";
      setThread(asked, [...getThread(asked), { id: uid(), role: "assistant", text: message }]);
    } finally {
      setBusy(false);
      setLoadingStatus(null);
    }
  }

  function updateCard(messageId: string, card: Card) {
    setThread(
      bot,
      getThread(bot).map((item) => (item.id === messageId ? { ...item, card } : item)),
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {aboutOpen ? null : (
          <button
            type="button"
            className="absolute top-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-card py-1 pr-3 pl-1 text-sm shadow-sm ring-1 ring-foreground/10"
            onClick={() => setAboutOpen(true)}
          >
            <BotAvatar botId={bot} size={28} quiet />
            <span>{config.name}</span>
          </button>
        )}
        <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <div className="flex items-center gap-3 pr-8">
                <BotAvatar botId={bot} size={44} status="happy" />
                <div className="flex flex-col gap-0.5">
                  <DialogTitle>{config.name}</DialogTitle>
                  <DialogDescription>{config.role}</DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium tracking-wide text-muted-foreground">WHAT I DO</p>
              <ul className="flex flex-col gap-2.5">
                {config.can.map((item) => {
                  const Icon = CAN_ICON[item.icon];
                  return (
                    <li key={item.text} className="flex items-start gap-2.5 text-sm">
                      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span>{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium tracking-wide text-muted-foreground">TRY ASKING</p>
              <div className="flex flex-col gap-2">
                {config.asks.slice(0, 3).map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ring-1 ring-foreground/15 hover:bg-accent"
                    onClick={() => {
                      setAboutOpen(false);
                      void reply(question);
                    }}
                  >
                    <span className="flex-1">{question}</span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>
        <div
          ref={listRef}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-4 pt-14 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {bot === "apply" ? <ApplyLive onError={(text) => setThread(bot, [...getThread(bot), { id: uid(), role: "assistant", text }])} /> : null}
          {!threadReady ? (
            <ThreadLoading bot={bot} name={config.name} />
          ) : messages.length === 0 ? (
            <EmptyThread
              bot={bot as Exclude<BotId, "interview">}
              gmailConnected={gmailConnected}
              deskError={deskError}
              showStarters={!blocked}
              onPick={(text) => void reply(text)}
            />
          ) : (
            messages.map((message) => {
              const mine = message.role === "user";
              const showCopy = bot === "mail" || bot === "tracker";
              return (
                <article key={message.id} className={mine ? "flex w-full justify-end" : "flex w-full justify-start"}>
                  <div
                    className={
                      mine
                        ? "group flex w-full max-w-[min(36rem,85%)] flex-col items-end gap-1"
                        : "group flex w-full min-w-0 max-w-[min(40rem,92%)] flex-col items-start gap-1"
                    }
                  >
                    {mine ? (
                      <p className="px-1 text-xs text-muted-foreground">You</p>
                    ) : (
                      <div className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                        <BotAvatar botId={bot} size={18} quiet />
                        <span>{config.name}</span>
                      </div>
                    )}
                      {message.handoff ? (
                        <div className="w-fit max-w-full overflow-hidden rounded-2xl rounded-bl-md bg-card text-sm ring-1 ring-foreground/10">
                          <p className="px-3 py-2 leading-6">{message.handoff.blurb}</p>
                          {message.handoff.cta?.disabled ? (
                            <p className="flex items-center gap-2 border-t border-foreground/10 px-3 py-2 text-xs text-foreground/50">
                              <BotAvatar botId={crewById(message.handoff.bot).bot.id} size={22} quiet />
                              {message.handoff.cta.label}
                            </p>
                          ) : message.handoff.cta ? (
                            <Link
                              href={message.handoff.cta.href}
                              className="flex items-center gap-2 border-t border-foreground/10 px-3 py-2 font-medium text-primary hover:bg-background"
                            >
                              <BotAvatar botId={crewById(message.handoff.bot).bot.id} size={22} quiet />
                              <span className="flex-1">{message.handoff.cta.label}</span>
                              <ArrowUpRight className="size-4 shrink-0" />
                            </Link>
                          ) : null}
                        </div>
                      ) : message.mailDetail ? (
                        <MailDetailView detail={message.mailDetail} />
                      ) : message.mailResults ? (
                        <MailResultsView results={message.mailResults} />
                      ) : message.kind === "capabilities" ? (
                        <div className="w-fit max-w-full rounded-2xl rounded-bl-md bg-card px-3 py-2.5 text-sm ring-1 ring-foreground/10">
                          <div className="flex flex-col gap-2">
                            <p className="text-xs font-medium tracking-wide text-muted-foreground">WHAT I DO</p>
                            <ul className="flex flex-col gap-2.5">
                              {config.can.map((item) => {
                                const Icon = CAN_ICON[item.icon];
                                return (
                                  <li key={item.text} className="flex items-start gap-2.5">
                                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                    <span>{item.text}</span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div
                            className={
                              mine
                                ? "w-fit max-w-full rounded-2xl rounded-br-md bg-primary px-3 py-2 text-sm text-primary-foreground"
                                : "w-fit max-w-full rounded-2xl rounded-bl-md bg-card px-3 py-2 text-sm ring-1 ring-foreground/10"
                            }
                          >
                            <p className={mine ? "whitespace-pre-line" : "whitespace-pre-line leading-6"}>{message.text}</p>
                          </div>
                          {message.card ? (
                            <div className="w-full">
                              <ThreadCard
                                card={message.card}
                                onChange={(card) => updateCard(message.id, card)}
                                onError={(text) => setThread(bot, [...getThread(bot), { id: uid(), role: "assistant", text, kind: "text" }])}
                              />
                            </div>
                          ) : null}
                        </>
                      )}
                    {showCopy ? (
                      <CopyMessageButton
                        text={copyTextForMessage(message, config.can.map((item) => item.text))}
                        align={mine ? "end" : "start"}
                      />
                    ) : null}
                  </div>
                </article>
              );
            })
          )}
          {busy ? (
            <p className="flex items-center gap-2 text-sm text-foreground/70">
              <Spinner /> {loadingStatus ?? `${config.name} is working…`}
            </p>
          ) : null}
        </div>
        {threadReady ? (
          blocked ? (
            <div className="shrink-0 px-4 pt-1 pb-3">
              <div className="flex min-h-16 items-center gap-3 rounded-xl bg-accent px-3 py-2 shadow-sm ring-1 ring-foreground/10">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">You've used all your credits for this month</p>
                  <p className="text-xs text-muted-foreground">
                    They reset on {formatReset(me.credits.resetsAt)}. Upgrade to keep going now.
                  </p>
                </div>
                <Button nativeButton={false} render={<Link href="/plan" />}>
                  {me.plan.tier === "free" ? "Upgrade" : "Add credits"}
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="shrink-0 px-4 pt-1 pb-3"
              onSubmit={(event) => {
                event.preventDefault();
                const text = draft.trim();
                if (!text || busy) return;
                setDraft("");
                void reply(text);
              }}
            >
              <div className="flex items-end gap-2 rounded-xl bg-accent px-2 py-1.5 shadow-sm ring-1 ring-foreground/10">
                <Textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={PLACEHOLDER[bot as Exclude<BotId, "interview">]}
                  rows={1}
                  className="max-h-40 min-h-11! flex-1 resize-none border-0! bg-transparent! px-1.5 py-1.5 shadow-none focus-visible:border-transparent! focus-visible:ring-0!"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <Button type="submit" size="icon" aria-label="Send" disabled={busy || !draft.trim()} className="shrink-0">
                  <SendHorizontal />
                </Button>
              </div>
              <p className="mt-1.5 px-1 text-xs text-muted-foreground">Press Shift + Enter to move to the next line.</p>
            </form>
          )
        ) : null}
      </section>
    </div>
  );
}

function copyTextForMessage(message: Msg, beats: string[]) {
  if (message.kind === "mail_results" && message.mailResults) {
    const results = message.mailResults;
    const items = [...results.exact, ...results.related].map((item) => [item.title, item.from, item.date].filter(Boolean).join(" / "));
    return [mailResultsSummary(results), ...items].filter(Boolean).join("\n");
  }
  if (message.kind === "mail_detail" && message.mailDetail) {
    const detail = message.mailDetail;
    const lines = [detail.line];
    const excerpt = detail.excerpt.trim();
    if (excerpt && excerpt !== detail.line) lines.push(excerpt);
    return lines.join("\n");
  }
  if (message.kind === "capabilities") {
    const text = message.text.trim();
    if (text && beats.length > 0 && beats.every((beat) => text.includes(beat))) return text;
    return beats.join("\n") || text;
  }
  return message.text;
}

function CopyMessageButton({ text, align = "start" }: { text: string; align?: "start" | "end" }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    if (copied || !text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
  };

  const label = copied ? "Copied" : "Copy";

  return (
    <TooltipProvider delay={400}>
      <Tooltip>
        <TooltipTrigger
          type="button"
          aria-label={label}
          data-copied={copied ? "true" : undefined}
          closeOnClick={false}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 data-[popup-open]:opacity-100 data-[copied=true]:opacity-100 [@media(hover:none)]:opacity-100"
          onClick={() => void copy()}
        >
          {copied ? <Check className="size-3.5 text-green-600" /> : <Copy className="size-3.5" />}
          <span className="sr-only">{label}</span>
        </TooltipTrigger>
        <TooltipContent side="bottom" align={align}>
          {label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function ThreadLoading({ bot, name }: { bot: BotId; name: string }) {
  const color = botById(bot)?.color ?? "var(--primary)";
  const reduced = useReducedMotion();
  const face = 52;

  return (
    <Empty className="px-2 py-16" role="status" aria-live="polite" aria-label={`${name} is loading`}>
      <EmptyHeader>
        <motion.div
          className="relative mb-1"
          style={{ width: face, height: face }}
          animate={reduced ? undefined : { y: [0, -3, 0] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        >
          {reduced ? null : (
            <>
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 box-border rounded-2xl"
                style={{ border: `2px solid ${color}`, transformOrigin: "50% 50%" }}
                animate={{ scale: [1, 1.45], opacity: [0.55, 0] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: "easeOut" }}
              />
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 box-border rounded-2xl"
                style={{ border: `2px solid ${color}`, transformOrigin: "50% 50%" }}
                animate={{ scale: [1, 1.28], opacity: [0.4, 0] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: "easeOut", delay: 0.35 }}
              />
            </>
          )}
          <div className="absolute inset-0 flex items-center justify-center overflow-visible">
            <BotAvatar botId={bot} size={face} status="loading" />
          </div>
        </motion.div>
        <EmptyDescription>{name} is opening your chat…</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function EmptyThread({
  bot,
  gmailConnected,
  deskError,
  showStarters,
  onPick,
}: {
  bot: Exclude<BotId, "interview">;
  gmailConnected: boolean | null;
  deskError: string | null;
  showStarters: boolean;
  onPick: (text: string) => void;
}) {
  if (bot === "mail") {
    const color = botById("mail")?.color ?? "var(--primary)";
    return (
      <Empty className="px-2 py-8">
        <div className="flex w-full max-w-md flex-col items-center gap-5">
          {deskError ? <p className="text-sm text-foreground/70">{deskError}</p> : null}
          {gmailConnected === false || Boolean(deskError) ? (
            <div className="w-full rounded-xl bg-card p-4 text-left ring-1 ring-foreground/10">
              <p className="text-sm">Connect Gmail so Daakiya can watch job mail. Nothing is sent until you approve it.</p>
              <form action={connectGmail} className="mt-3">
                <Button type="submit">Connect Gmail</Button>
              </form>
            </div>
          ) : null}
          <EmptyHeader>
            <EmptyDescription>Reads your inbox for job mail and keeps drafts ready for you to review.</EmptyDescription>
          </EmptyHeader>
          {showStarters ? (
            <div className="flex w-full flex-col gap-2.5">
              {MAIL_BLANK.map(({ icon: Icon, text }) => (
                <Button
                  key={text}
                  type="button"
                  variant="outline"
                  className="h-auto! w-full! justify-start! rounded-xl! bg-card! px-3.5! py-3! font-normal! whitespace-normal! shadow-sm hover:bg-accent!"
                  onClick={() => onPick(text)}
                >
                  <Icon data-icon="inline-start" style={{ color }} />
                  <span className="min-w-0 flex-1 text-left">{text}</span>
                  <ArrowUpRight data-icon="inline-end" style={{ color }} />
                </Button>
              ))}
              <button type="button" className="self-center text-sm text-muted-foreground hover:text-foreground" onClick={() => onPick(MAIL_MORE)}>
                More · {MAIL_MORE}
              </button>
            </div>
          ) : null}
        </div>
      </Empty>
    );
  }

  if (bot === "tracker") {
    const color = botById("tracker")?.color ?? "var(--primary)";
    return (
      <Empty className="px-2 py-8">
        <div className="flex w-full max-w-md flex-col items-center gap-5">
          {deskError ? <p className="text-sm text-foreground/70">{deskError}</p> : null}
          <EmptyHeader>
            <EmptyDescription>Keeps the ledger of your applications and surfaces follow-ups that are waiting.</EmptyDescription>
          </EmptyHeader>
          {showStarters ? (
            <div className="flex w-full flex-col gap-2.5">
              {TRACKER_BLANK.map(({ icon: Icon, text }) => (
                <Button
                  key={text}
                  type="button"
                  variant="outline"
                  className="h-auto! w-full! justify-start! rounded-xl! bg-card! px-3.5! py-3! font-normal! whitespace-normal! shadow-sm hover:bg-accent!"
                  onClick={() => onPick(text)}
                >
                  <Icon data-icon="inline-start" style={{ color }} />
                  <span className="min-w-0 flex-1 text-left">{text}</span>
                  <ArrowUpRight data-icon="inline-end" style={{ color }} />
                </Button>
              ))}
              <button type="button" className="self-center text-sm text-muted-foreground hover:text-foreground" onClick={() => onPick(TRACKER_MORE)}>
                More · {TRACKER_MORE}
              </button>
            </div>
          ) : null}
        </div>
      </Empty>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-3 py-8">
      {deskError ? <p className="text-sm text-foreground/70">{deskError}</p> : null}
      {bot === "resume" ? (
        <p className="text-sm text-foreground/70">
          Paste a job description. Tailoring costs {CREDIT_COSTS.resumeTailor} credits and uses only facts from your profile.
        </p>
      ) : null}
      {showStarters ? (
        <div className="flex flex-col gap-2">
          {STARTERS[bot].map((prompt) => (
            <Button key={prompt} type="button" variant="outline" className="h-auto justify-start px-3 py-2 text-left text-sm whitespace-normal" onClick={() => onPick(prompt)}>
              {prompt}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function asMailResults(value: unknown) {
  const parsed = mailResultsSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function mailReply(value: unknown, fallback: string): Pick<Msg, "text" | "kind" | "mailResults"> {
  const mailResults = asMailResults(value);
  if (!mailResults) return { kind: "text", text: fallback };
  return { kind: "mail_results", text: mailResultsSummary(mailResults), mailResults };
}

function asDraft(value: unknown): Draft | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<Draft>;
  if (!row.id || !row.to || !row.subject || typeof row.body !== "string" || !row.status) return null;
  return {
    id: String(row.id),
    to: String(row.to),
    subject: String(row.subject),
    body: String(row.body),
    status: String(row.status),
    warning: String(row.warning ?? ""),
  };
}

function mapMailChatReply(
  data: {
    reply: string;
    mail_results?: unknown;
    mail_detail?: unknown;
    draft?: unknown;
    drafts?: unknown;
    credits?: number;
  },
  text: string,
  cueKind: string,
): Pick<Msg, "text" | "card" | "kind" | "mailResults" | "mailDetail" | "handoff"> & { credits?: number } {
  if (data.mail_results) {
    return { ...mailReply(data.mail_results, data.reply), credits: data.credits };
  }
  const detail = mailDetailSchema.safeParse(data.mail_detail);
  if (detail.success) {
    return { kind: "mail_detail", text: detail.data.line, mailDetail: detail.data, credits: data.credits };
  }
  const draft = asDraft(data.draft);
  if (draft) {
    return {
      kind: "drafts",
      text: data.reply || "Draft ready. You click Send.",
      card: { type: "drafts", drafts: [draft] },
      credits: data.credits,
    };
  }
  const drafts = Array.isArray(data.drafts) ? data.drafts.map(asDraft).filter((item): item is Draft => Boolean(item)) : [];
  if (drafts.length) {
    return {
      kind: "drafts",
      text: data.reply || daakiyaDrafts(drafts.length, false),
      card: { type: "drafts", drafts },
      credits: data.credits,
    };
  }
  if (cueKind === "explain" && isDaakiyaCapabilitiesAsk(text)) {
    return { kind: "capabilities", text: data.reply };
  }
  return { kind: "text", text: data.reply, credits: data.credits };
}

async function runTurn(
  bot: Exclude<BotId, "interview">,
  text: string,
  gmailConnected: boolean | null,
  previousReply: string,
  onStatus?: (text: string) => void,
): Promise<Pick<Msg, "text" | "card" | "kind" | "mailResults" | "mailDetail" | "handoff"> & { credits?: number }> {
  const intent = bot === "mail" ? daakiyaIntent(text, undefined, previousReply) : null;
  const mailFaq = intent?.kind === "chat" && intent.cue.kind === "explain";
  if (!mailFaq) {
    const handoff = crewHandoff(bot, text);
    if (handoff) return { kind: "handoff", text: handoff.blurb, handoff };
    const intro = crewIntro(bot, text);
    if (intro) return { kind: "text", text: intro };
  }
  const q = text.toLowerCase();
  if (bot === "mail" && intent) {
    if (intent.kind === "detail") {
      if (gmailConnected === false) {
        const data = await fetchDaakiyaChat({ text, previousReply }, { timeoutMs: 45_000, onStatus });
        return mapMailChatReply(data, text, "access");
      }
      const data = await apiPost<{ mail_detail?: MailDetail; text?: string; credits?: number }>("/api/mail/detail", { text }, { timeoutMs: 45_000 });
      const detail = mailDetailSchema.safeParse(data.mail_detail);
      if (!detail.success) return { kind: "text", text: data.text || "Run a search first.", credits: data.credits };
      return { kind: "mail_detail", text: detail.data.line, mailDetail: detail.data, credits: data.credits };
    }
    if (intent.kind === "check" && intent.window && gmailConnected !== false) {
      const data = await apiPost<{ mail_results?: MailResults; digest?: { summary?: string } | null; credits?: number }>(
        "/api/mail/check",
        {
          after: intent.window.after.toISOString(),
          before: intent.window.before?.toISOString(),
          domains: intent.window.domains,
          label: intent.window.label,
          platform: intent.window.platform,
          text,
        },
        { timeoutMs: 60_000 },
      );
      return { ...mailReply(data.mail_results, data.digest?.summary || `No job mail in ${intent.window.label}.`), credits: data.credits };
    }
    if (intent.kind === "check" && gmailConnected === false) {
      const data = await fetchDaakiyaChat({ text, previousReply }, { timeoutMs: 45_000, onStatus });
      return mapMailChatReply(data, text, "access");
    }
    if (intent.kind === "chat") {
      const data = await fetchDaakiyaChat({ text, previousReply }, { timeoutMs: 45_000, onStatus });
      return mapMailChatReply(data, text, intent.cue.kind);
    }
    if (intent.kind === "draft_list") {
      const data = await apiGet<{ drafts: Draft[] }>("/api/mail/drafts");
      const pending = data.drafts.filter((item) => item.status === "pending");
      return {
        kind: "drafts",
        text: daakiyaDrafts(pending.length, false),
        card: { type: "drafts", drafts: pending },
      };
    }
    if (intent.kind === "draft_send") {
      const data = await apiPost<{ sent: boolean; text: string; draft?: Draft }>("/api/mail/drafts/send", {});
      if (!data.draft) return { kind: "text", text: data.text };
      return { kind: "drafts", text: data.text, card: { type: "drafts", drafts: [data.draft] } };
    }
    if (intent.kind === "draft_compose") {
      if (!intent.target) return { kind: "text", text: DRAFT_NEEDS_NAME };
      if (gmailConnected === false) {
        const data = await fetchDaakiyaChat({ text, previousReply }, { timeoutMs: 45_000, onStatus });
        return mapMailChatReply(data, text, "access");
      }
      const data = await apiPost<{ clarify?: string; text?: string; draft?: Draft; credits?: number }>(
        "/api/mail/drafts",
        { text },
        { timeoutMs: 60_000 },
      );
      if (!data.draft) return { kind: "text", text: data.clarify || data.text || "Which email or company?", credits: data.credits };
      return {
        kind: "drafts",
        text: data.text || "Draft ready. You click Send.",
        card: { type: "drafts", drafts: [data.draft] },
        credits: data.credits,
      };
    }
    if (intent.kind === "last") {
      const data = await apiGet<{ digests: Digest[] }>("/api/mail/check");
      const digest = data.digests[0] ?? null;
      return mailReply(digest?.mailResults, digest ? digest.summary : "No mail check yet. Ask me to check Gmail.");
    }
    const checked = await apiPost<{ mail_results?: MailResults; digest?: { summary?: string } | null; credits?: number }>("/api/mail/check", undefined, { timeoutMs: 60_000 });
    return { ...mailReply(checked.mail_results, checked.digest?.summary || "Mail check finished."), credits: checked.credits };
  }
  if (bot === "resume") {
    if (q.includes("cost")) {
      return { text: `Tailoring a resume costs ${CREDIT_COSTS.resumeTailor} credits. Parsing an uploaded resume costs ${TASK_CREDITS.resume_parse}.` };
    }
    if (q.includes("last") || q.includes("show")) {
      const data = await apiGet<{ resumes: { id: string; result: ResumeResult }[] }>("/api/resume");
      const latest = data.resumes[0];
      if (!latest) return { text: "No tailored resume yet. Paste a job description and I’ll start one." };
      return { text: latest.result.headline || "Here is the latest resume.", card: { type: "resume", id: latest.id, result: latest.result } };
    }
    return {
      text: `Paste the job description. This uses ${CREDIT_COSTS.resumeTailor} credits and only facts already on your profile.`,
      card: { type: "resume-form" },
    };
  }
  if (bot === "apply") {
    if (q.includes("token") || q.includes("create")) {
      const issued = await apiPost<{ token: string }>("/api/settings");
      return {
        text: "Copy this token into the extension. It is shown once and expires in 30 days.",
        card: { type: "apply", token: issued.token },
      };
    }
    if (q.includes("apply") || q.includes("naukri") || q.includes("batch")) {
      return {
        text: `Paste Naukri job links in the batch box. Harkara applies and submits. A confirmed apply costs ${APPLY_CREDIT_COST} credits. Keep your laptop open and Chrome running.`,
      };
    }
    return {
      text: "Install the extension, paste a token, then start a Naukri batch from this chat. Harkara submits after the site shows Applied.",
      card: { type: "apply", token: null },
    };
  }
  if (q.includes("log") || q.includes("add")) {
    return { text: "Tell me the company and role. I’ll add it to the ledger.", card: { type: "add-app" } };
  }
  if (q.includes("follow")) {
    const result = await apiPost<{ created: number }>("/api/tracker");
    return { text: result.created ? `I opened ${result.created} follow-up reminders.` : "No follow-ups are due." };
  }
  const data = await apiGet<{ applications: Application[] }>("/api/applications");
  return {
    text: data.applications.length ? "Here is the ledger." : "No applications yet.",
    card: { type: "apps", rows: data.applications.slice(0, 8) },
  };
}

function mailKindLabel(label: string) {
  if (label === "applied" || label === "update") return "Applied";
  if (label === "rejection") return "Rejection";
  if (label === "invite" || label === "interview") return "Invite";
  if (label === "alert" || label === "other") return "Alert";
  return label;
}

function formatMailDate(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(date);
}

function mailFacts(item: DigestItem) {
  const hit = roleAtCompany(item.subject) ?? (item.company ? roleAtCompany(item.company) : null);
  const title = hit?.role || cleanSubject(item.subject) || (item.role && item.role.toLowerCase() !== "job" ? item.role : "Job email");
  const where = hit?.place || item.place || hit?.company || "";
  const platform = item.platform || platformLabel(item.from || "");
  const when = formatMailDate(item.date);
  return { title, meta: [where, platform, when].filter(Boolean).join(" · ") };
}

function MailRow({ item }: { item: DigestItem }) {
  const facts = mailFacts(item);
  return (
    <a
      href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(item.messageId)}`}
      target="_blank"
      rel="noreferrer"
      className="flex items-start justify-between gap-3 rounded-lg bg-card px-3 py-2 ring-1 ring-foreground/10"
    >
      <span className="min-w-0">
        <span className="block font-medium">{facts.title}</span>
        {facts.meta ? <span className="mt-0.5 block text-xs text-foreground/60">{facts.meta}</span> : null}
      </span>
      <span className="shrink-0 text-xs text-foreground/60">{item.relevance === "related" ? "Related" : mailKindLabel(item.label)}</span>
    </a>
  );
}

function ThreadCard({
  card,
  onChange,
  onError,
}: {
  card: Card;
  onChange: (card: Card) => void;
  onError: (text: string) => void;
}) {
  if (card.type === "drafts") {
    return (
      <div className="mt-2 flex flex-col gap-3">
        {card.drafts.map((draft) => (
          <DraftCard key={draft.id} draft={draft} onError={onError} />
        ))}
      </div>
    );
  }
  if (card.type === "digest") {
    const items = (card.digest?.items ?? []).filter((item) => item.relevance === "exact" || item.relevance === "related" || !isBulkApplyDigest(item.subject));
    if (!items.length) return null;
    const exact = items.filter((item) => item.relevance !== "related");
    const related = items.filter((item) => item.relevance === "related");
    return (
      <div className="mt-2 flex flex-col gap-2 text-sm">
        {exact.map((item) => (
          <MailRow key={item.messageId} item={item} />
        ))}
        {related.length ? <p className="px-1 pt-1 text-xs text-foreground/60">Related</p> : null}
        {related.map((item) => (
          <MailRow key={item.messageId} item={item} />
        ))}
      </div>
    );
  }
  if (card.type === "resume-form") {
    return <ResumeForm onError={onError} />;
  }
  if (card.type === "resume") {
    return (
      <div className="mt-2 flex flex-col gap-2 rounded-xl bg-card p-3 text-sm ring-1 ring-foreground/10">
        <p className="font-medium">{card.result.headline}</p>
        <p className="text-foreground/70">{card.result.summary}</p>
        {card.result.experience.slice(0, 2).map((job) => (
          <p key={`${job.company}-${job.title}`}>
            {job.title} — {job.company}
          </p>
        ))}
        {card.result.flaggedClaims.slice(0, 3).map((flag) => (
          <p key={flag.claim} className="text-foreground/70">
            Review: {flag.claim}
          </p>
        ))}
        <a className="font-medium text-primary underline-offset-4 hover:underline" href={`/api/resume/${card.id}/pdf`}>
          Download PDF
        </a>
      </div>
    );
  }
  if (card.type === "apply") {
    return (
      <div className="mt-2 flex flex-col gap-2 rounded-xl bg-card p-3 text-sm ring-1 ring-foreground/10">
        <ol className="flex list-decimal flex-col gap-1 pl-4">
          <li>Install PaanchMunshi Apply from the Chrome Web Store.</li>
          <li>Create a token here and paste it into the extension.</li>
          <li>Open Chrome on this computer and keep the laptop awake.</li>
          <li>Paste Naukri job links and start a batch. Harkara clicks Apply and Submit.</li>
        </ol>
        <p className="text-foreground/70">The Chrome Web Store listing is not published yet. Use the install link from the person who set up PaanchMunshi for you.</p>
        {card.token ? <p className="break-all rounded-md bg-muted px-2 py-1 font-mono text-xs">{card.token}</p> : null}
      </div>
    );
  }
  if (card.type === "apps") {
    const color = botById("tracker")?.color ?? "var(--primary)";
    return (
      <div className="mt-2 flex w-full max-w-[min(40rem,92%)] flex-col gap-2 text-sm">
        {card.rows.length === 0 ? (
          <div className="rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10">No applications yet. Ask me to log one.</div>
        ) : (
          card.rows.map((row) => (
            <div key={row.id} className="flex items-start justify-between gap-3 rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10">
              <span className="min-w-0">
                <span className="block font-medium">{row.role}</span>
                <span className="mt-0.5 block text-xs text-foreground/60">
                  {[row.company, row.platform, row.status.replaceAll("_", " ")].filter(Boolean).join(" · ")}
                </span>
              </span>
              <List className="mt-0.5 size-4 shrink-0 text-muted-foreground" style={{ color }} />
            </div>
          ))
        )}
        <Link
          href="/desk/tracker"
          className="inline-flex items-center gap-1 self-start px-1 font-medium text-primary underline-offset-4 hover:underline"
        >
          Open full tracker
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    );
  }
  return <AddAppForm onSaved={onChange} onError={onError} />;
}

function DraftCard({ draft, onError }: { draft: Draft; onError: (text: string) => void }) {
  const [body, setBody] = useState(draft.body);
  const [status, setStatus] = useState(draft.status);
  const [busy, setBusy] = useState(false);

  async function act(action: "send" | "discard") {
    setBusy(true);
    try {
      await apiPost(`/api/mail/drafts/${draft.id}`, { action, body });
      setStatus(action === "send" ? "sent" : "discarded");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update the draft.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-card p-3 text-sm ring-1 ring-foreground/10">
      <p className="font-medium">
        {draft.subject} · {draft.to}
      </p>
      {draft.warning ? <p className="text-foreground/70">{draft.warning}</p> : null}
      <Textarea value={body} onChange={(event) => setBody(event.target.value)} disabled={status !== "pending"} />
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button type="button" disabled={busy} onClick={() => void act("send")}>
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Send
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void act("discard")}>
            Discard
          </Button>
        </div>
      ) : (
        <p className="text-foreground/70">{status === "sent" ? "Sent." : "Discarded."}</p>
      )}
    </div>
  );
}

function ResumeForm({ onError }: { onError: (text: string) => void }) {
  const me = useMe();
  const [job, setJob] = useState("");
  const [result, setResult] = useState<{ id: string; result: ResumeResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const cost = CREDIT_COSTS.resumeTailor;
  const canTailor = me.credits.left >= cost;

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-xl bg-card p-3 text-sm ring-1 ring-foreground/10">
      {canTailor ? (
        <>
          <Textarea
            value={job}
            onChange={(event) => setJob(event.target.value)}
            placeholder="Paste the job description"
            rows={6}
          />
          <Button
            type="button"
            disabled={busy || job.trim().length < 40}
            onClick={() => {
              setBusy(true);
              apiPost<{ id: string; result: ResumeResult }>("/api/resume", { jobDescription: job }, { timeoutMs: 60_000 })
                .then(setResult)
                .catch((error: Error) => onError(error instanceof ApiError ? error.message : error.message))
                .finally(() => setBusy(false));
            }}
          >
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Tailor resume · {cost} credits
          </Button>
        </>
      ) : (
        <p>{creditShortfall(cost, me.credits.left)}</p>
      )}
      {result ? (
        <div className="flex flex-col gap-1">
          <p className="font-medium">{result.result.headline}</p>
          <a className="font-medium text-primary underline-offset-4 hover:underline" href={`/api/resume/${result.id}/pdf`}>
            Download PDF
          </a>
        </div>
      ) : null}
    </div>
  );
}

function AddAppForm({
  onSaved,
  onError,
}: {
  onSaved: (card: Card) => void;
  onError: (text: string) => void;
}) {
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="mt-2 flex w-full max-w-[min(40rem,92%)] flex-col gap-3 rounded-xl bg-card p-3.5 text-sm shadow-sm ring-1 ring-foreground/10"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        apiPost("/api/applications", { company, role, platform: "other", status: "applied" })
          .then(async () => {
            const data = await apiGet<{ applications: Application[] }>("/api/applications");
            onSaved({ type: "apps", rows: data.applications.slice(0, 8) });
          })
          .catch((error: Error) => onError(error.message))
          .finally(() => setBusy(false));
      }}
    >
      <p className="text-xs font-medium tracking-wide text-muted-foreground">LOG AN APPLICATION</p>
      <Input value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company" required />
      <Input value={role} onChange={(event) => setRole(event.target.value)} placeholder="Role" required />
      <Button type="submit" disabled={busy || !company.trim() || !role.trim()} className="self-start">
        {busy ? <Spinner data-icon="inline-start" /> : null}
        Add to ledger
      </Button>
    </form>
  );
}
