import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { getPlace, PLACE_STATUS } from "@/lib/places/store";
import { photosToText } from "@/lib/places/photos";
import { aiConfigured } from "@/lib/ai/groq";
import { Badge, Notice, PageHeader } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm";
import { PlaceEditor } from "@/components/admin/place-editor";
import { PhotoUpload } from "@/components/admin/photo-upload";
import { uploadsConfigured } from "@/lib/uploads";
import { removePlace } from "../actions";
import type { SearchParams } from "@/lib/admin/list";

export const metadata = { title: "Edit place" };


export default async function EditPlace({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const user = await requirePage("places.read", `/admin/places/${id}`);
  const raw = await searchParams;
  const item = await getPlace(decodeURIComponent(id));
  if (!item) notFound();
  return (
    <>
      <PageHeader title={item.name} intro={`/${item.slug || item.id} · ${item.category}`}>
        <Badge tone={item.status === "approved" ? "ok" : item.status === "hidden" ? "bad" : "warn"}>{PLACE_STATUS[item.status]}</Badge>
        {item.status === "approved" && (
          <Link className="admin-button" href={`/places/${item.slug || item.id}`} target="_blank">
            View public page ↗
          </Link>
        )}
        <Link className="admin-button" href="/admin/places">
          ← All places
        </Link>
      </PageHeader>
      <Notice message={raw.notice} tone="ok" />
      <Notice message={raw.error} tone="bad" />
      <div className="admin-two">
        <PlaceEditor
          item={item}
          photosText={photosToText(item.photos)}
          canWrite={can(user.role, "places.write")}
          aiConfigured={aiConfigured()}
        />
        <div>
          {can(user.role, "places.write") && (
            <section className="admin-card">
              <h2>Upload photos</h2>
              {item.photos.length > 0 && (
                <div className="admin-photos" style={{ marginBottom: 12 }}>
                  {item.photos.map((p) => (
                    <figure key={p.url}>
                      <img src={p.url} alt={p.alt} loading="lazy" />
                      <figcaption>{p.author || p.provider}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
              <PhotoUpload placeId={item.id} enabled={uploadsConfigured()} />
            </section>
          )}
          <section className="admin-card">
            <h2>Sources & credits</h2>
            <p>{item.source || "Owner"}</p>
            {item.sourceUrl && (
              <p>
                <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                  {item.sourceUrl}
                </a>
              </p>
            )}
            {item.price?.sourceUrl && (
              <p>
                Price source:{" "}
                <a href={item.price.sourceUrl} target="_blank" rel="noreferrer">
                  {new URL(item.price.sourceUrl).host}
                </a>{" "}
                · checked {item.price.checkedAt || item.price.updatedAt.slice(0, 10)}
              </p>
            )}
          </section>
          {can(user.role, "places.delete") && (
            <section className="admin-card">
              <h2>Delete</h2>
              <p className="admin-muted">
                Places used by bookings, inventory or deals are hidden instead of deleted, so history stays intact.
              </p>
              <form action={removePlace}>
                <input type="hidden" name="id" value={item.id} />
                <ConfirmButton message={`Delete “${item.name}”? This cannot be undone.`}>Delete place</ConfirmButton>
              </form>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
