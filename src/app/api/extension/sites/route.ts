import { handle, json } from "@/lib/api";
import { enabledMatchPatterns } from "@/lib/job-sites";
import { readCustomJobSites, readWatchBoards } from "@/lib/mail-query";
import { requireExtensionUser } from "@/lib/session";

export async function GET(request: Request) {
  return handle(async () => {
    const user = await requireExtensionUser(request);
    if (!user) return json({ error: "Extension token was rejected." }, 401);
    const watch = readWatchBoards(user.watchBoards);
    const customs = readCustomJobSites(user.customJobSites);
    return json({ matches: enabledMatchPatterns(watch, customs) });
  });
}
