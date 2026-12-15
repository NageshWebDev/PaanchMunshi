"use client";

import { BotAvatar } from "@/components/bot-avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BOTS, statusLabel, type BotStatus } from "@/lib/bots";

const STATUSES: BotStatus[] = ["idle", "working", "needs-you", "sleeping", "happy", "loading"];
const SIZES = [32, 48, 72] as const;

export function AvatarDemo() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl tracking-tight">Avatars</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Every munshi in every status. Move the pointer to test eye tracking. Ustaad stays at 60% opacity.
        </p>
      </div>
      <div className="flex flex-col gap-4">
        {SIZES.map((size) => (
          <div key={size} className="flex flex-wrap items-end gap-4">
            <p className="w-10 text-sm text-muted-foreground">{size}</p>
            {BOTS.map((bot) => (
              <BotAvatar key={`${bot.id}-${size}`} botId={bot.id} size={size} status="idle" />
            ))}
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {BOTS.flatMap((bot) =>
          STATUSES.map((status) => (
            <Card key={`${bot.id}-${status}`}>
              <CardHeader>
                <CardTitle>
                  {bot.name} · {bot.role}
                </CardTitle>
                <CardDescription>{statusLabel(status)}</CardDescription>
              </CardHeader>
              <CardContent className="flex justify-center py-6">
                <BotAvatar botId={bot.id} size={80} status={status} />
              </CardContent>
            </Card>
          )),
        )}
      </div>
    </div>
  );
}
