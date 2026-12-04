"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/session";
import { auditContext, auditQuery, recordAudit } from "@/lib/audit";
import { back, failure, formObject, isRedirect } from "@/lib/admin/form";
import { database } from "@/lib/db";
import { dedupeKey, eventInputSchema, eventsFromCsv, expiresAt } from "@/lib/events-db/core";
import { recordFromInput, upsertEvents } from "@/lib/events-db/store";
import { runEventsJob } from "@/lib/events-db/job";
import { uploadImage } from "@/lib/uploads";
import { HttpError } from "@/lib/hub/security";

const BASE = "/admin/events";
const idSchema = z.string().regex(/^ev_[a-z0-9]{8,40}$/);
const refresh = () => {
  revalidatePath("/");
  revalidatePath("/events");
  revalidatePath(BASE);
};

/** Optional photo upload (Vercel Blob) or a typed URL/path. */
async function photo(fd: FormData, typed: string | undefined) {
  const file = fd.get("photo");
  if (file instanceof File && file.size > 0) return uploadImage(file, "events");
  return typed;
}

export async function saveEvent(formData: FormData) {
  const raw = formObject(formData);
  const id = raw.id ? idSchema.parse(raw.id) : null;
  try {
    const actor = await authorize("events.manage");
    const v = eventInputSchema.parse(raw);
    const image = await photo(formData, v.image);
    const sql = database();
    if (!id) {
      const r = await upsertEvents([{ ...recordFromInput({ ...v, image }, "manual") }], actor.id, { ownerEdit: true });
      if (!r.added) throw new HttpError(409, r.skipped ? "This event is already in the list (same title, day and place) or its date has passed." : "Nothing was added.");
      await recordAudit(actor, "event.create", v.title, { start: v.start });
    } else {
      const exp = expiresAt(v.startsAt, v.endsAt, v.dateOnly);
      const key = dedupeKey(v.titleRu || v.title, v.startsAt, v.place);
      const clash = await sql`SELECT id FROM events WHERE dedupe_key=${key} AND id<>${id}`;
      if (clash.length) throw new HttpError(409, "Another event with the same title, day and place already exists.");
      await sql.transaction([
        sql`UPDATE events SET title=${v.title}, title_ru=${v.titleRu ?? null}, description=${v.description ?? ""}, description_ru=${v.descriptionRu ?? null},
            category=${v.category}, place=${v.place}, starts_at=${v.startsAt.toISOString()}, ends_at=${v.endsAt?.toISOString() ?? null}, date_only=${v.dateOnly},
            expires_at=${exp.toISOString()}, source_url=${v.url ?? null}, image=${image ?? null}, price_text=${v.price ?? null}, dedupe_key=${key},
            owner_edited=true, updated_at=now(),
            status=CASE WHEN ${exp.toISOString()}::timestamptz >= now() THEN 'upcoming' ELSE status END,
            archived_at=CASE WHEN ${exp.toISOString()}::timestamptz >= now() THEN NULL ELSE archived_at END
            WHERE id=${id}`,
        auditQuery(actor, await auditContext(), "event.update", id, { title: v.title, start: v.start }),
      ]);
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(id ? `${BASE}/${id}` : `${BASE}/new`, failure(error), "bad");
  }
  refresh();
  back(BASE, id ? "Event saved." : "Event added.");
}

const bulkSchema = z.object({
  action: z.enum(["archive", "restore", "hide", "show", "delete"]),
  ids: z.union([z.string(), z.array(z.string())]).transform((v) => (Array.isArray(v) ? v : [v])).pipe(z.array(idSchema).min(1, "select at least one event").max(200)),
  back: z.string().regex(/^\/admin\/events(\?[\w=&%.+-]*)?$/).catch(BASE),
});

/** Archive / restore / hide / show / delete one or many events. */
export async function bulkEvents(formData: FormData) {
  let n = 0;
  let to = BASE;
  try {
    const actor = await authorize("events.manage");
    const v = bulkSchema.parse(formObject(formData));
    to = v.back;
    const sql = database();
    const rows =
      v.action === "archive"
        ? await sql`UPDATE events SET status='archived', archived_at=now(), owner_edited=true, updated_at=now() WHERE id = ANY(${v.ids}) AND status='upcoming' RETURNING id`
        : v.action === "restore"
          ? await sql`UPDATE events SET status='upcoming', archived_at=NULL, updated_at=now() WHERE id = ANY(${v.ids}) AND status='archived' AND expires_at >= now() RETURNING id`
          : v.action === "hide" || v.action === "show"
            ? await sql`UPDATE events SET hidden=${v.action === "hide"}, owner_edited=true, updated_at=now() WHERE id = ANY(${v.ids}) RETURNING id`
            : await sql`DELETE FROM events WHERE id = ANY(${v.ids}) RETURNING id`;
    n = rows.length;
    await recordAudit(actor, `event.${v.action}`, v.ids.slice(0, 20).join(","), { count: n });
    if (v.action === "restore" && n < v.ids.length)
      back(to, `${n} restored. Events whose date has passed can't be restored — edit the date first.`, n ? "ok" : "bad");
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(to, failure(error), "bad");
  }
  refresh();
  back(to, `${n} event${n === 1 ? "" : "s"} updated.`);
}

export async function importCsv(formData: FormData) {
  let summary = "";
  try {
    const actor = await authorize("events.manage");
    const file = formData.get("file");
    const text = file instanceof File && file.size > 0 ? (file.size > 1_000_000 ? "" : await file.text()) : String(formData.get("text") || "");
    if (!text.trim()) throw new HttpError(400, "Choose a CSV file (max 1 MB) or paste CSV text.");
    const { events, errors } = eventsFromCsv(text);
    const r = await upsertEvents(events.map((e) => recordFromInput(e, "csv")), actor.id, { ownerEdit: true });
    await recordAudit(actor, "event.import.csv", "csv", { rows: events.length, ...r, errors: errors.length });
    summary = `CSV: ${r.added} added, ${r.updated} updated, ${r.skipped} skipped (duplicates or past dates)${errors.length ? `. ${errors.length} row(s) with errors: ${errors.slice(0, 5).join(" | ")}` : "."}`;
    if (!events.length) back(BASE, summary || errors.join(" | "), "bad");
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(BASE, failure(error), "bad");
  }
  refresh();
  back(BASE, summary);
}

export async function runNow() {
  let msg = "";
  try {
    const actor = await authorize("events.manage");
    const s = await runEventsJob("manual");
    await recordAudit(actor, "event.job.run", "events", { added: s.added, archived: s.archived, deleted: s.deleted });
    msg = `Done: ${s.added} added, ${s.updated} updated, ${s.archived} archived, ${s.deleted} deleted.`;
  } catch (error) {
    if (isRedirect(error)) throw error;
    back(BASE, failure(error), "bad");
  }
  refresh();
  back(BASE, msg);
}
