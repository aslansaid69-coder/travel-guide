import "server-only";
import seed from "@/data/events.json";
import { fetchPublicEvents } from "@/lib/public-events";
import { normalizeEvent, type TravelEvent } from "@/lib/event-core";
import { archiveAndPurge, logRun, recordFromTravelEvent, upsertEvents, type EventRecord } from "./store";

/**
 * Daily events job (Vercel Cron → /api/cron/events, or "Run now" in the admin panel):
 * 1. archive events that are over, delete ones archived more than 30 days ago;
 * 2. import upcoming events from free sources (Sxodim public listings + the bundled curated list);
 *    duplicates are merged by title + day + venue.
 * Each run is logged in cron_runs with what was added/removed.
 */
export async function runEventsJob(trigger: "cron" | "manual" = "cron") {
  return logRun("events", trigger, async () => {
    const cleanup = await archiveAndPurge();
    const sources: Record<string, { found: number; added: number; updated: number; skipped: number; error?: string }> = {};
    const importFrom = async (name: string, load: () => Promise<TravelEvent[]>) => {
      try {
        const list = await load();
        const records = list.map((e) => recordFromTravelEvent(e, name)).filter((r): r is EventRecord => !!r);
        sources[name] = { found: list.length, ...(await upsertEvents(records)) };
      } catch (error) {
        sources[name] = { found: 0, added: 0, updated: 0, skipped: 0, error: error instanceof Error ? error.message.slice(0, 200) : "failed" };
      }
    };
    await importFrom("sxodim", async () => (await fetchPublicEvents()).events);
    await importFrom("curated", async () => seed.map(normalizeEvent).filter((e): e is TravelEvent => !!e));
    const added = Object.values(sources).reduce((n, s) => n + s.added, 0);
    const updated = Object.values(sources).reduce((n, s) => n + s.updated, 0);
    return { ...cleanup, added, updated, sources };
  });
}
