"use client";

import Link from "next/link";
import { BotAvatar } from "@/components/bot-avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { botName, type BotId } from "@/lib/bots";
import { PANCHAYAT_EMPTY } from "@/lib/panchayat";

export type PanchayatItem = {
  id: string;
  botId: BotId;
  message: string;
  detail?: string;
  at: string;
  href: string | null;
};

function when(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function Row({ item }: { item: PanchayatItem }) {
  const body = (
    <>
      <BotAvatar botId={item.botId} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-5">{item.message}</span>
        {item.detail ? <span className="mt-0.5 block text-[13px] leading-5 text-muted-foreground">{item.detail}</span> : null}
        <time className="text-xs text-muted-foreground" dateTime={item.at}>
          {botName(item.botId)} · {when(item.at)}
        </time>
      </span>
    </>
  );
  const className = "flex items-start gap-3 rounded-lg px-1 py-2.5 hover:bg-accent";
  if (!item.href) return <div className={className}>{body}</div>;
  return (
    <Link href={item.href} className={className}>
      {body}
    </Link>
  );
}

export function Panchayat({ items }: { items: PanchayatItem[] }) {
  return (
    <Card>
      <CardContent>
        {items.length === 0 ? (
          <Empty className="border-0 px-0 py-2">
            <EmptyHeader>
              <EmptyDescription>{PANCHAYAT_EMPTY}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ol aria-label="Activity log" className="flex flex-col">
            {items.map((item) => (
              <li key={item.id}>
                <Row item={item} />
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
