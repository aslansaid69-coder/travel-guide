import "server-only";
import { database } from "@/lib/db";
import { itemSchema, type CatalogItem } from "@/lib/hub/types";
import { quoteTour } from "@/lib/tours/service";

type Lang = "en" | "ru" | "kk";
export const kzt = (minor: number) =>
  `${Math.round(minor / 100).toLocaleString("ru-RU")} ₸`;

/** All published places (the catalog is small; matching happens in memory). */
export async function publishedPlaces(): Promise<CatalogItem[]> {
  const rows =
    await database()`SELECT data,status FROM hub_catalog WHERE status='approved' AND COALESCE((data->>'closed')::boolean,false)=false ORDER BY (data->>'sort')::int DESC NULLS LAST LIMIT 400`;
  return rows.flatMap((r) => {
    const p = itemSchema.safeParse({ ...(r.data as object), status: r.status });
    return p.success ? [p.data] : [];
  });
}

export const nameIn = (i: CatalogItem, lang: Lang) =>
  (lang === "ru" && i.nameRu) || (lang === "kk" && i.nameKk) || i.name;

export function entrancePrice(i: CatalogItem) {
  if (i.priceStatus === "not_found" || !i.price) return "price not found";
  if (i.price.type === "free") return "free";
  const range = `${kzt(i.price.min)}${i.price.max > i.price.min ? `–${kzt(i.price.max)}` : ""}`;
  const per =
    i.price.type === "per-group" || i.price.type === "fixed"
      ? "per group"
      : "per person";
  return `${range} ${per}${i.price.source === "estimated" ? " (unofficial estimate)" : ""}`;
}

/** Facts the AI may use about one place — only data from our database. */
export function placeFact(i: CatalogItem, lang: Lang) {
  return {
    id: i.id,
    name: nameIn(i, lang),
    link: `/places/${i.slug || i.id}`,
    addToTour: `/build?add=${encodeURIComponent(i.id)}`,
    category: i.category,
    region: i.region || "Almaty",
    typicalVisitMinutes: i.duration,
    entrance: entrancePrice(i),
    priceSource: i.price?.sourceUrl || undefined,
    hours: i.hours || undefined,
    description: (
      (lang === "ru" && i.descriptionRu) ||
      (lang === "kk" && i.descriptionKk) ||
      i.description
    ).slice(0, 350),
  };
}

/** Approximate tour price from the one pricing engine (2 adults unless stated). */
export async function estimateFor(ids: string[], lang: Lang, adults = 2) {
  const r = await quoteTour({
    placeIds: ids.slice(0, 6),
    adults,
    children: 0,
    language: lang,
  });
  const e = r.estimate;
  return {
    places: r.places.map((p) => p.name),
    travellers: e.people,
    approximateTotal: `${kzt(e.total.min)} – ${kzt(e.total.max)}`,
    breakdown: e.lines.map(
      (l) =>
        `${l.label}: ${l.min === l.max ? kzt(l.min) : `${kzt(l.min)} – ${kzt(l.max)}`}`,
    ),
    days: e.days,
    distanceKm: Math.round(e.distanceKm),
    entrancePriceNotFound: e.unpricedPlaces,
    disclaimer: e.disclaimer,
    bookAt: `/build?add=${encodeURIComponent(ids[0])}`,
  };
}
