import { daakiyaAgentEnabled, daakiyaIntent } from "@/lib/daakiya-chat";
import { APPLY_CREDIT_COST, TASK_CREDITS } from "@/lib/plans";
import type { BotId } from "@/lib/bots";

type LiveBot = Exclude<BotId, "interview">;

/** Cheapest paid action this chat can start. Free chats use 0. */
export function cheapestActionCost(bot: LiveBot) {
  if (bot === "mail") return TASK_CREDITS.email_classify;
  if (bot === "resume") return TASK_CREDITS.resume_tailor;
  if (bot === "apply") return APPLY_CREDIT_COST;
  return 0;
}

export function composerBlocked(left: number, bot: LiveBot) {
  if (left <= 0) return true;
  const cheapest = cheapestActionCost(bot);
  return cheapest > 0 && left < cheapest;
}

export function creditShortfall(cost: number, left: number) {
  return `That needs ${cost} credits and you have ${left}.`;
}

/** Agent reads are free (mail_chat). Only a successful propose_draft charges email_draft. */
export function agentCreditsCharged(tools: string[]) {
  return tools.includes("propose_draft") ? TASK_CREDITS.email_draft : 0;
}

/** Credits a chat turn will spend. 0 means the turn itself is free. */
export function turnCost(bot: LiveBot, text: string) {
  const q = text.toLowerCase();
  if (bot === "mail") {
    const intent = daakiyaIntent(text);
    // Agent remounts mail actions to chat; meter draft charge only after propose_draft succeeds.
    if (daakiyaAgentEnabled() && intent.kind === "chat") return 0;
    if (intent.kind === "chat" || intent.kind === "last") return 0;
    if (intent.kind === "draft_list" || intent.kind === "draft_send") return 0;
    if (intent.kind === "draft_compose") return intent.target ? TASK_CREDITS.email_draft : 0;
    return TASK_CREDITS.email_classify;
  }
  if (bot === "resume") {
    if (q.includes("cost") || q.includes("last") || q.includes("show")) return 0;
    return TASK_CREDITS.resume_tailor;
  }
  if (bot === "apply") {
    if (q.includes("token") || q.includes("create") || /\bhow\b/.test(q)) return 0;
    if (q.includes("apply") || q.includes("naukri") || q.includes("batch")) return APPLY_CREDIT_COST;
    return 0;
  }
  return 0;
}
