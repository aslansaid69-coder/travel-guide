import { requirePage } from "@/lib/auth/session";
import { configuredProviders, defaultProvider } from "@/lib/places/providers";
import { PageHeader } from "@/components/admin/ui";
import { PlaceImport } from "@/components/admin/place-import";
import { createManualPlace } from "../actions";
import { SubmitButton } from "@/components/admin/confirm";
import { Notice } from "@/components/admin/ui";

export const metadata = { title: "Add place" };

export default async function NewPlace({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requirePage("places.import", "/admin/places/new");
  const providers = configuredProviders().map((p) => ({
    id: p.id,
    label: p.label,
    policy: p.policy,
  }));
  return (
    <>
      <PageHeader
        title="Add a place"
        intro="Add a place yourself, or import from a free public source. Every new place starts as a draft for your review."
      />
      <Notice message={(await searchParams).error} tone="bad" />
      <section className="admin-card">
        <h2>Add your own place</h2>
        <p>
          No API key or external search is needed. Copy coordinates from the
          location on your map; enter facts you can verify.
        </p>
        <form action={createManualPlace} className="admin-form">
          <label>
            Place name
            <input name="name" required minLength={2} maxLength={180} />
          </label>
          <div className="admin-row">
            <label>
              Category
              <select name="category">
                {[
                  "mountains",
                  "viewpoint",
                  "park",
                  "museum",
                  "market",
                  "restaurant",
                  "cafe",
                  "shop",
                  "activity",
                  "transfer",
                  "rental",
                ].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Region
              <input
                name="region"
                required
                defaultValue="Almaty"
                maxLength={120}
              />
            </label>
            <label>
              City
              <input name="city" defaultValue="Almaty" maxLength={120} />
            </label>
          </div>
          <div className="admin-row">
            <label>
              Latitude
              <input
                name="lat"
                type="number"
                step="any"
                min={-90}
                max={90}
                required
                placeholder="43.2389"
              />
            </label>
            <label>
              Longitude
              <input
                name="lng"
                type="number"
                step="any"
                min={-180}
                max={180}
                required
                placeholder="76.8897"
              />
            </label>
          </div>
          <label>
            Your description
            <textarea name="description" maxLength={1800} rows={4} />
          </label>
          <SubmitButton>Create draft and continue</SubmitButton>
        </form>
      </section>
      <details className="admin-card">
        <summary>Import from a free public source</summary>
        <PlaceImport providers={providers} initial={defaultProvider().id} />
      </details>
    </>
  );
}
