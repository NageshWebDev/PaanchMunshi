import { redirect } from "next/navigation";
import { DeskChat } from "@/components/desk-chat";
import { isBotId } from "@/lib/bots";
import { saveLastBot } from "@/lib/last-bot";
import { getMe } from "@/lib/me";
import { requireUser } from "@/lib/session";
import { appEntry } from "@/lib/setup-steps";

export default async function DeskPage({
  searchParams,
}: {
  searchParams: Promise<{ bot?: string }>;
}) {
  const { bot } = await searchParams;
  const user = await requireUser();
  if (!user) redirect("/signin");
  if (bot && isBotId(bot)) {
    await saveLastBot(String(user._id), user.lastBot, bot);
    return <DeskChat bot={bot} />;
  }
  const me = await getMe();
  const setupComplete = Boolean(me?.setup.steps.every((step) => step.done));
  redirect(appEntry(setupComplete, Boolean(me?.greetingSeen), me?.lastBot ?? ""));
}
