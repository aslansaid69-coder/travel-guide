import "server-only";
import { randomUUID } from "node:crypto";
import { database } from "@/lib/db";
import { normalizeEvent, type TravelEvent } from "@/lib/event-core";
import { almatyDate, almatyIso, dedupeKey, expiresAt, parseAlmatyDate, type EventInput } from "./core";

/** A provider-neutral event ready to be stored. */
export type EventRecord = {
  source: string;
  sourceUrl?: string;
  title: string;
  titleRu?: string;
  description?: string;
  descriptionRu?: string;
  category: string;
  place: string;
  startsAt: Date;
  endsAt: Date | null;
  dateOnly: boolean;
  image?: string;
  imageAlt?: string;
  price?: string;
};

export function recordFromInput(v: EventInput, source: "manual" | "csv"): EventRecord {
  return {
    source,
    sourceUrl: v.url,
    title: v.title,
    titleRu: v.titleRu,
    description: v.description,
    descriptionRu: v.descriptionRu,
    category: v.category,
    place: v.place,
    startsAt: v.startsAt,
    endsAt: v.endsAt,
    dateOnly: v.dateOnly,
    image: v.image,
    price: v.price,
  };
}

/** Converts an event read from a public source (Sxodim, curated seed) into a record. */
export function recordFromTravelEvent(e: TravelEvent, source: string): EventRecord | null {
  const start = parseAlmatyDate(e.startDate);
  if (!start) return null;
  const end = e.endDate ? parseAlmatyDate(e.endDate) : null;
  // Generated category artwork is recomputed on read; only keep a real, owned picture.
  const ownImage = e.image && !/^\/images\/events\//.test(e.image) && !/not an? [\w-]+ photograph/i.test(e.imageAlt || "") ? e.image : undefined;
  return {
    source,
    sourceUrl: e.sourceUrl,
    title: e.title,
    titleRu: e.titleRu,
    description: e.description,
    descriptionRu: e.descriptionRu,
    category: e.category,
    place: e.place,
    startsAt: start.date,
    endsAt: end?.date ?? null,
    dateOnly: start.dateOnly || !!e.dateOnly,
    image: ownImage,
    imageAlt: ownImage ? e.imageAlt : undefined,
  };
}

/**
 * Inserts new events and refreshes ones we already have (same title + day + venue).
 * Events edited by staff or archived by staff are never overwritten by an import.
 */
export async function upsertEvents(records: EventRecord[], actor: string | null = null, opts: { ownerEdit?: boolean } = {}) {
  const sql = database();
  let added = 0,
    updated = 0,
    skipped = 0;
  const now = new Date();
  for (const r of records) {
    const exp = expiresAt(r.startsAt, r.endsAt, r.dateOnly);
    if (exp < now) {
      skipped++;
      continue;
    }
    const key = dedupeKey(r.titleRu || r.title, r.startsAt, r.place);
    const rows = await sql`
      INSERT INTO events(id,source,source_url,title,title_ru,description,description_ru,category,place,starts_at,ends_at,date_only,expires_at,image,image_alt,price_text,dedupe_key,created_by,owner_edited)
      VALUES(${`ev_${randomUUID().replace(/-/g, "").slice(0, 16)}`},${r.source},${r.sourceUrl ?? null},${r.title},${r.titleRu ?? null},${r.description ?? ""},${r.descriptionRu ?? null},
             ${r.category},${r.place},${r.startsAt.toISOString()},${r.endsAt?.toISOString() ?? null},${r.dateOnly},${exp.toISOString()},${r.image ?? null},${r.imageAlt ?? null},${r.price ?? null},${key},${actor},${!!opts.ownerEdit})
      ON CONFLICT (dedupe_key) DO UPDATE SET
        source_url=COALESCE(EXCLUDED.source_url, events.source_url), title=EXCLUDED.title, title_ru=COALESCE(EXCLUDED.title_ru, events.title_ru),
        category=EXCLUDED.category, ends_at=EXCLUDED.ends_at, expires_at=EXCLUDED.expires_at, starts_at=EXCLUDED.starts_at,
        image=COALESCE(EXCLUDED.image, events.image), image_alt=COALESCE(EXCLUDED.image_alt, events.image_alt), updated_at=now()
      WHERE events.owner_edited=false AND events.status='upcoming' AND events.source <> 'manual'
      RETURNING (xmax = 0) AS inserted`;
    if (!rows.length) skipped++;
    else if (rows[0].inserted) added++;
    else updated++;
  }
  return { added, updated, skipped };
}

/** Archives events whose time is over (kept 30 days for restore), then deletes long-archived ones. */
export async function archiveAndPurge() {
  const sql = database();
  const archived = await sql`UPDATE events SET status='archived', archived_at=now(), updated_at=now() WHERE status='upcoming' AND expires_at < now() RETURNING id, title`;
  const deleted = await sql`DELETE FROM events WHERE status='archived' AND archived_at < now() - interval '30 days' RETURNING id, title`;
  return {
    archived: archived.length,
    deleted: deleted.length,
    archivedTitles: archived.slice(0, 20).map((r) => String(r.title)),
    deletedTitles: deleted.slice(0, 20).map((r) => String(r.title)),
  };
}

type Row = Record<string, unknown>;
/** DB row → the TravelEvent shape the site already renders (adds category artwork via normalizeEvent). */
export function rowToTravelEvent(r: Row): TravelEvent | null {
  const starts = new Date(String(r.starts_at));
  const ends = r.ends_at ? new Date(String(r.ends_at)) : null;
  const dateOnly = !!r.date_only;
  return normalizeEvent({
    id: String(r.id),
    title: String(r.title),
    titleRu: r.title_ru ? String(r.title_ru) : undefined,
    description: String(r.description || "") || "See the original listing for venue details, tickets and schedule changes.",
    descriptionRu: r.description_ru ? String(r.description_ru) : undefined,
    startDate: dateOnly ? almatyDate(starts) : almatyIso(starts),
    endDate: ends ? (dateOnly ? almatyDate(ends) : almatyIso(ends)) : undefined,
    dateOnly,
    place: String(r.place),
    category: String(r.category),
    image: r.image ? String(r.image) : undefined,
    imageAlt: r.image_alt ? String(r.image_alt) : undefined,
    sourceName: r.source === "sxodim" ? "Sxodim" : "Almaty, with love",
    sourceUrl: r.source_url ? String(r.source_url) : `${process.env.NEXT_PUBLIC_SITE_URL || "https://almaty-travel-guide.vercel.app"}/events#${String(r.id)}`,
    priceText: r.price_text ? String(r.price_text) : undefined,
  });
}

/** Upcoming, visible events, soonest first. `null` when the table is empty (first deploy: fall back to snapshots). */
export async function upcomingEvents(limit = 60): Promise<TravelEvent[] | null> {
  const sql = database();
  const [rows, any] = await Promise.all([
    sql`SELECT * FROM events WHERE status='upcoming' AND hidden=false AND expires_at >= now() ORDER BY starts_at, id LIMIT ${limit}`,
    sql`SELECT EXISTS(SELECT 1 FROM events) AS any`,
  ]);
  if (!any[0]?.any) return null;
  return rows.map(rowToTravelEvent).filter((e): e is TravelEvent => !!e);
}

/** Wraps a job: one cron_runs row with what happened (or the error). */
export async function logRun<T extends Record<string, unknown>>(job: string, trigger: string, fn: () => Promise<T>) {
  const sql = database();
  const [run] = await sql`INSERT INTO cron_runs(job,trigger) VALUES(${job},${trigger}) RETURNING id`;
  try {
    const summary = await fn();
    await sql`UPDATE cron_runs SET finished_at=now(), ok=true, summary=${JSON.stringify(summary)}::jsonb WHERE id=${run.id}`;
    return summary;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
    await sql`UPDATE cron_runs SET finished_at=now(), ok=false, error=${message} WHERE id=${run.id}`;
    throw error;
  }
}
