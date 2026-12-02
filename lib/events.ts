import seed from "@/data/events.json";
import { normalizeEvent, type TravelEvent } from "./event-core";
import { visibleEvents } from "./event-view";
import { readSnapshot } from "./updates/store";
import { database } from "./db";
export async function getEvents() {
  const fallback = seed
    .map(normalizeEvent)
    .filter((e): e is TravelEvent => !!e);
  try {
    const [snapshot, automatic] = await Promise.all([
      readSnapshot<TravelEvent[]>("events.curated"),
      readSnapshot<TravelEvent[]>("events.public.sxodim"),
    ]);
    const sql = database();
    const approved =
      await sql`SELECT COALESCE(published_data,data) AS data FROM content_candidates WHERE kind='events' AND (status='approved' OR published_data IS NOT NULL) ORDER BY updated_at DESC LIMIT 500`;
    const records = approved
      .map((r) => normalizeEvent(r.data))
      .filter((e): e is TravelEvent => !!e);
    return {
      events: visibleEvents([
        ...records,
        // Re-normalize stored snapshots so picture/label fixes apply without waiting for the next refresh.
        ...(automatic?.data || []).map(normalizeEvent).filter((e): e is TravelEvent => !!e),
        ...(snapshot?.data || fallback).map(normalizeEvent).filter((e): e is TravelEvent => !!e),
      ]).slice(0, 24),
      fetchedAt: automatic?.lastSuccess || snapshot?.lastSuccess || null,
      warnings:
        automatic?.status === "failed" || snapshot?.status === "failed"
          ? ["Event source unavailable; retained last dated listings."]
          : [],
    };
  } catch {
    return {
      events: visibleEvents(fallback),
      fetchedAt: null,
      warnings: [
        "Live update status unavailable; showing bundled approved events.",
      ],
    };
  }
}
