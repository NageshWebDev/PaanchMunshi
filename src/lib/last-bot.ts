import { BOTS, isBotId } from "@/lib/bots";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";

/** Plain server write. Not a server action, so rendering the desk does not refresh the page. */
export async function saveLastBot(userId: string, current: string | null | undefined, bot: string) {
  if (!isBotId(bot) || BOTS.find((item) => item.id === bot)?.comingSoon) return;
  if (current === bot) return;
  await connectDB();
  await User.updateOne({ _id: userId }, { $set: { lastBot: bot } });
}
