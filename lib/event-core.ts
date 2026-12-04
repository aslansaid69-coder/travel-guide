export { visibleEvents } from "./event-view";
import { XMLParser } from "fast-xml-parser";

export type TravelEvent = {
  id: string;
  title: string;
  titleRu?: string;
  descriptionRu?: string;
  startDate: string;
  endDate?: string;
  dateOnly?: boolean;
  place: string;
  category: string;
  description: string;
  image: string;
  imageAlt: string;
  imageLabel?: string;
  sourceName: string;
  sourceUrl: string;
  verifiedAt?: string;
  /** Price as written by staff, e.g. "from 5 000 ₸". Never estimated. */
  priceText?: string;
};
export type EventSource = {
  id: string;
  name: string;
  url: string;
  format: "json" | "rss";
  enabled: boolean;
  permissionConfirmed: boolean;
  permissionNote: string;
  tokenEnv?: string;
};
export function safeHttps(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}
function validDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2}))?$/.test(
      value,
    )
  )
    return false;
  const date = new Date(value);
  return (
    !Number.isNaN(date.valueOf()) &&
    new Date(value.slice(0, 10)).toISOString().slice(0, 10) ===
      value.slice(0, 10)
  );
}
export function normalizeEvent(value: unknown): TravelEvent | null {
  if (!value || typeof value !== "object") return null;
  const e = value as Record<string, unknown>;
  const textFields = [
    "id",
    "title",
    "place",
    "category",
    "description",
    "sourceName",
  ];
  if (
    !textFields.every(
      (k) =>
        typeof e[k] === "string" &&
        (e[k] as string).trim().length > 0 &&
        (e[k] as string).length <= 3000,
    )
  )
    return null;
  if (!validDate(e.startDate) || !safeHttps(e.sourceUrl)) return null;
  if (
    e.endDate !== undefined &&
    (!validDate(e.endDate) || new Date(e.endDate) < new Date(e.startDate))
  )
    return null;
  // Only bundled, licensed images render automatically. Add approved assets locally first.
  // Generic "city scenery" placeholders are replaced by venue photos or event-type artwork.
  const placeholder =
    typeof e.imageAlt === "string" && /not an? [\w-]+ photograph/i.test(e.imageAlt);
  const localImage =
    !placeholder &&
    typeof e.image === "string" &&
    (/^\/images\/[\w/-]+\.(jpg|png|webp)$/.test(e.image) ||
      // Staff uploads (Vercel Blob, re-encoded and EXIF-stripped by lib/uploads.ts).
      /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/events\/[\w-]+\.webp$/.test(e.image));
  const art = eventArt(String(e.category), String(e.title), String(e.place), typeof e.titleRu === "string" ? e.titleRu : "");
  return {
    id: e.id as string,
    title: e.title as string,
    ...(typeof e.titleRu === "string"
      ? { titleRu: e.titleRu.slice(0, 300) }
      : {}),
    ...(typeof e.descriptionRu === "string"
      ? { descriptionRu: e.descriptionRu.slice(0, 1000) }
      : {}),
    place: e.place as string,
    category: e.category as string,
    description: (e.description as string)
      .replace(/<[^>]*>/g, "")
      .slice(0, 500),
    startDate: e.startDate,
    ...(e.endDate ? { endDate: e.endDate as string } : {}),
    dateOnly: e.dateOnly === true || e.startDate.length === 10,
    sourceUrl: e.sourceUrl,
    sourceName: e.sourceName as string,
    image: localImage ? (e.image as string) : art.image,
    imageAlt:
      localImage && typeof e.imageAlt === "string" ? e.imageAlt : art.imageAlt,
    imageLabel:
      localImage && typeof e.imageLabel === "string" ? e.imageLabel : art.imageLabel,
    verifiedAt: typeof e.verifiedAt === "string" ? e.verifiedAt : undefined,
    ...(typeof e.priceText === "string" && e.priceText.trim() ? { priceText: e.priceText.trim().slice(0, 120) } : {}),
  };
}
export function parseEventFeed(
  body: string,
  source: EventSource,
): TravelEvent[] {
  let records: unknown[];
  if (source.format === "json") {
    const data = JSON.parse(body);
    records = Array.isArray(data) ? data : data.events;
  } else {
    // This is an event RSS contract, not news RSS. Never use pubDate as an event date.
    const parser = new XMLParser({
      ignoreAttributes: false,
      processEntities: false,
    });
    const rss = parser.parse(body);
    const items = rss?.rss?.channel?.item || [];
    const list = Array.isArray(items) ? items : [items];
    records = list.map((i: Record<string, unknown>) => ({
      id: `${source.id}:${typeof i.guid === "string" ? i.guid : i.link}`,
      title: i.title,
      startDate: i["event:startDate"],
      endDate: i["event:endDate"],
      place: i["event:location"],
      category: i.category || "Culture",
      description: i.description,
      sourceUrl: i.link,
      sourceName: source.name,
    }));
  }
  if (!Array.isArray(records))
    throw new Error("Feed must contain an events array");
  return records
    .slice(0, 500)
    .map(normalizeEvent)
    .filter((e): e is TravelEvent => e !== null);
}
export async function fetchEventSources(
  sources: EventSource[],
  seeds: unknown[],
  fetcher: typeof fetch = fetch,
) {
  const warnings: string[] = [];
  const remote = await Promise.all(
    sources
      .filter(
        (s) => s.enabled && s.permissionConfirmed && s.permissionNote.trim(),
      )
      .map(async (s) => {
        try {
          if (!safeHttps(s.url)) throw new Error("Feed requires HTTPS");
          const token = s.tokenEnv ? process.env[s.tokenEnv] : undefined;
          if (s.tokenEnv && !token)
            throw new Error("Missing configured feed token");
          const response = await fetcher(s.url, {
            headers: {
              Accept:
                s.format === "json"
                  ? "application/json"
                  : "application/rss+xml, application/xml",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: AbortSignal.timeout(8000),
            cache: "no-store",
            redirect: "error",
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          // Bounded streaming read protects the server from oversized feeds, even without Content-Length.
          const reader = response.body?.getReader();
          if (!reader) throw new Error("Empty response");
          const chunks: Uint8Array[] = [];
          let size = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 2_000_000) {
              await reader.cancel();
              throw new Error("Feed exceeds 2 MB");
            }
            chunks.push(value);
          }
          const bytes = new Uint8Array(size);
          let offset = 0;
          chunks.forEach((chunk) => {
            bytes.set(chunk, offset);
            offset += chunk.length;
          });
          return parseEventFeed(new TextDecoder().decode(bytes), s);
        } catch (error) {
          warnings.push(
            `${s.id}: ${error instanceof Error ? error.message : "Feed unavailable"}`,
          );
          return [];
        }
      }),
  );
  const curated = seeds
    .map(normalizeEvent)
    .filter((e): e is TravelEvent => e !== null);
  // Authorized updates win over curated records with the same ID.
  return {
    events: [...remote.flat(), ...curated],
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}

const VENUES: { re: RegExp; image: string; name: string }[] = [
  { re: /medeu|медеу|медеу/i, image: "/images/medeu.jpg", name: "Medeu" },
  { re: /shymbulak|chimbulak|шымбулак|чимбулак|шымбұлақ/i, image: "/images/shymbulak.jpg", name: "Shymbulak" },
  { re: /kok[\s-]?tobe|кок[\s-]?тобе|көктөбе/i, image: "/images/kok-tobe.jpg", name: "Kok-Tobe" },
  { re: /green bazaar|зел[её]ный базар|көк базар/i, image: "/images/bazaar.jpg", name: "Green Bazaar" },
];
const KINDS: { kind: string; re: RegExp; label: string }[] = [
  { kind: "comedy", re: /comedy|stand.?up|стендап|юмор|комеди/i, label: "Comedy night" },
  { kind: "theatre", re: /theat|театр|спектакл|опер|балет|ballet|opera|musical|мюзикл/i, label: "Theatre" },
  { kind: "music", re: /music|concert|festival|jazz|dj|концерт|фестивал|музык|джаз|рок|orchestra|оркестр/i, label: "Music" },
  { kind: "exhibition", re: /exhibit|museum|gallery|art|выставк|музе|галере|арт/i, label: "Exhibition" },
  { kind: "sport", re: /sport|match|marathon|race|hockey|football|ski|спорт|матч|марафон|забег|хоккей|футбол|турнир/i, label: "Sport" },
  { kind: "kids", re: /kids|children|family|детск|дет[еи]й|семейн|мастер-класс/i, label: "Family & kids" },
];
/** A picture that is honest about what it is: the real venue when known, otherwise event-type artwork. */
export function eventArt(category: string, title: string, place: string, titleRu = "") {
  const where = `${place} ${title} ${titleRu}`;
  const venue = VENUES.find((v) => v.re.test(where));
  if (venue)
    return { image: venue.image, imageAlt: `${venue.name}, the event venue (not an event photograph)`, imageLabel: `Venue: ${venue.name}` };
  const text = `${category} ${title} ${titleRu}`;
  const k = KINDS.find((x) => x.re.test(text));
  // Three colour variants per type so a week of concerts doesn't look identical.
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const v = (h % 3) + 1;
  return k
    ? { image: `/images/events/${k.kind}-${v}.webp`, imageAlt: `${k.label} illustration`, imageLabel: k.label }
    : { image: `/images/events/local-${v}.webp`, imageAlt: "Almaty event illustration", imageLabel: "Local event" };
}
