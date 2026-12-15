"use client";

import { BotAvatar } from "@/components/bot-avatar";
import { BOTS } from "@/lib/bots";
import { cn } from "@/lib/utils";

const PLACES = [
  "lg:absolute lg:top-2 lg:left-[6%]",
  "lg:absolute lg:top-0 lg:right-[8%]",
  "lg:absolute lg:top-[38%] lg:left-[22%]",
  "lg:absolute lg:top-[42%] lg:right-[4%]",
  "lg:absolute lg:bottom-2 lg:left-[46%]",
] as const;

export function CrewCluster({
  size = 96,
  layout = "cluster",
}: {
  size?: number;
  layout?: "cluster" | "row";
}) {
  if (layout === "row") {
    return (
      <ul className="flex flex-wrap items-center justify-center gap-2" aria-label="Your crew">
        {BOTS.map((bot) => (
          <li key={bot.id}>
            <BotAvatar botId={bot.id} size={size} status="idle" />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="relative mx-auto grid w-full min-w-0 max-w-md grid-cols-2 justify-items-center gap-x-3 gap-y-8 sm:max-w-lg lg:block lg:h-[440px] lg:max-w-none" aria-label="Your crew">
      {BOTS.map((bot, index) => (
        <li key={bot.id} className={cn("group relative flex w-28 flex-col items-center", PLACES[index])}>
          <BotAvatar botId={bot.id} size={size} status="idle" />
          <span className="mt-1 text-xs font-medium text-foreground">{bot.name}</span>
        </li>
      ))}
    </ul>
  );
}
