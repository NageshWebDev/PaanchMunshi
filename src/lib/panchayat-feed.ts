import { BotEvent } from "@/lib/models";
import { PANCHAYAT_LIMIT, toPanchayatItem, type PanchayatItem } from "@/lib/panchayat";
import { recordFinishedSetup } from "@/lib/setup-log";

export async function loadPanchayat(userId: unknown): Promise<PanchayatItem[]> {
  await recordFinishedSetup(String(userId));
  const events = await BotEvent.find({ userId }).sort({ createdAt: -1 }).limit(PANCHAYAT_LIMIT).lean();
  return events
    .map((event) =>
      toPanchayatItem({
        id: String(event._id),
        type: event.type,
        sourceBot: event.sourceBot,
        applicationId: event.applicationId ? String(event.applicationId) : null,
        payload: event.payload,
        createdAt: event.createdAt,
      }),
    )
    .filter((item): item is PanchayatItem => item !== null);
}
