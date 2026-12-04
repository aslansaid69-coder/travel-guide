import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { Notice, PageHeader } from "@/components/admin/ui";
import { SubmitButton } from "@/components/admin/confirm";
import { EVENT_CATEGORIES, almatyDate } from "@/lib/events-db/core";
import { uploadsConfigured } from "@/lib/uploads";
import { saveEvent } from "../actions";

export const metadata = { title: "Edit event" };
export const dynamic = "force-dynamic";

const local = (d: unknown, dateOnly: boolean) => {
  if (!d) return "";
  const x = new Date(String(d));
  return dateOnly ? almatyDate(x) : new Date(x.getTime() + 5 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
};

export default async function EventEditor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requirePage("events.manage", "/admin/events");
  const { id } = await params;
  const sp = await searchParams;
  const isNew = id === "new";
  const r = isNew ? null : /^ev_[a-z0-9]{8,40}$/.test(id) ? (await database()`SELECT * FROM events WHERE id=${id}`)[0] : null;
  if (!isNew && !r) notFound();
  const dateOnly = !!r?.date_only;
  return (
    <>
      <PageHeader title={isNew ? "Add event" : "Edit event"} intro="Dates are Almaty time. Leave the time out for all-day events. The event disappears from the site after its end (or start, if no end).">
        <Link className="admin-button" href="/admin/events">← All events</Link>
      </PageHeader>
      <Notice message={sp.error} tone="bad" />
      <form action={saveEvent} className="admin-form admin-card">
        {r && <input type="hidden" name="id" value={String(r.id)} />}
        <label>
          Title (English) *
          <input name="title" required minLength={2} maxLength={300} defaultValue={String(r?.title ?? "")} />
        </label>
        <label>
          Title (Russian)
          <input name="titleRu" maxLength={300} defaultValue={String(r?.title_ru ?? "")} />
        </label>
        <div className="admin-row">
          <label>
            Start * <small>2026-12-31 or 2026-12-31 19:00</small>
            <input name="start" required pattern="\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?" defaultValue={local(r?.starts_at, dateOnly)} placeholder="2026-12-31 19:00" />
          </label>
          <label>
            End <small>optional</small>
            <input name="end" pattern="\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?" defaultValue={local(r?.ends_at, dateOnly)} placeholder="2026-12-31 22:00" />
          </label>
        </div>
        <label>
          Place / venue *
          <input name="place" required minLength={2} maxLength={300} defaultValue={String(r?.place ?? "")} />
        </label>
        <label>
          Category
          <select name="category" defaultValue={String(r?.category ?? "Local events")}>
            {[...new Set([...(r ? [String(r.category)] : []), ...EVENT_CATEGORIES])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Short description (English)
          <textarea name="description" rows={3} maxLength={3000} defaultValue={String(r?.description ?? "")} />
        </label>
        <label>
          Short description (Russian)
          <textarea name="descriptionRu" rows={3} maxLength={3000} defaultValue={String(r?.description_ru ?? "")} />
        </label>
        <label>
          Price as written by the organiser <small>leave empty if unknown — never guess</small>
          <input name="price" maxLength={120} defaultValue={String(r?.price_text ?? "")} placeholder="from 5 000 ₸" />
        </label>
        <label>
          Link to tickets / details (https://…)
          <input name="url" type="url" maxLength={1000} defaultValue={String(r?.source_url ?? "")} />
        </label>
        <label>
          Photo {uploadsConfigured() ? "(JPG/PNG/WebP, max 4 MB — only photos you may use)" : "(uploads need BLOB_READ_WRITE_TOKEN)"}
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={!uploadsConfigured()} />
        </label>
        <input type="hidden" name="image" value={String(r?.image ?? "")} />
        <p className="admin-muted">Without a photo, the site shows artwork for the event type.</p>
        <SubmitButton>{isNew ? "Add event" : "Save changes"}</SubmitButton>
      </form>
    </>
  );
}
