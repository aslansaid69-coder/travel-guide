import { HttpError } from "@/lib/hub/security";
import type { Photo } from "@/lib/hub/types";
import { usage } from "@/lib/platform/store";
import { clean, fetchJson, guessCategory } from "../http";
import { ALMATY, type PlaceImport, type PlaceProvider, type PlaceSearchResult } from "../types";
import { commonsPhotos, wikipediaSummary } from "./wikipedia";

/**
 * OpenStreetMap via Nominatim (free, no key). Data © OpenStreetMap contributors, ODbL.
 * Usage policy: identify the app (User-Agent), at most ~1 request/second, no bulk geocoding —
 * fine for an admin typing searches. Photos come from Wikimedia Commons with licence checks.
 */
type NominatimPlace = {
  osm_type: "node" | "way" | "relation";
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  category?: string;
  type?: string;
  namedetails?: Record<string, string>;
  extratags?: Record<string, string>;
};
const BASE = "https://nominatim.openstreetmap.org";
const TYPE_LETTER = { node: "N", way: "W", relation: "R" } as const;
// Kazakhstan-wide view box, biased towards Almaty and Almaty Region.
const VIEWBOX = "73.0,45.5,81.5,41.5";

let last = 0;
async function politely() {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

/** Commons file from OSM tags (wikimedia_commons=File:… or image=…commons…). */
export function commonsFileFromTags(tags: Record<string, string> = {}) {
  const raw = tags.wikimedia_commons || tags.image || "";
  const m = raw.match(/(?:^|\/)(File:[^?#|]+)/i);
  return m ? decodeURIComponent(m[1]).replace(/_/g, " ") : "";
}
export const osmExternalId = (p: Pick<NominatimPlace, "osm_type" | "osm_id">) => `${TYPE_LETTER[p.osm_type]}${p.osm_id}`;

function nameOf(p: NominatimPlace) {
  return clean(p.namedetails?.["name:en"] || p.name || p.namedetails?.name || p.display_name.split(",")[0], 180);
}

export const osm: PlaceProvider = {
  id: "osm",
  label: "OpenStreetMap (free)",
  policy:
    "Free and open data (© OpenStreetMap contributors, ODbL). Stores coordinates, address, opening hours and website with attribution; photos only from Wikimedia Commons with an open licence.",
  configured: () => true,
  async search(query) {
    await usage("osm-nominatim-search");
    await politely();
    const url = new URL(`${BASE}/search`);
    for (const [k, v] of Object.entries({
      q: query,
      format: "jsonv2",
      limit: "10",
      countrycodes: "kz",
      viewbox: VIEWBOX,
      namedetails: "1",
      extratags: "1",
      "accept-language": "en",
    }))
      url.searchParams.set(k, v);
    const rows = await fetchJson<NominatimPlace[]>(url, { label: "OpenStreetMap" });
    return rows.map((p): PlaceSearchResult => {
      const file = commonsFileFromTags(p.extratags);
      return {
        provider: "osm",
        externalId: osmExternalId(p),
        name: nameOf(p),
        address: clean(p.display_name, 300),
        lat: Number(p.lat),
        lng: Number(p.lon),
        rating: null,
        ratingCount: null,
        photoUrl: file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/^File:/, ""))}?width=320` : "",
        photoAttribution: file ? "Wikimedia Commons" : "",
        photoAttributionUrl: file ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(file.replace(/ /g, "_"))}` : "",
        category: guessCategory(p.type, p.category, p.name),
        mapsUrl: `https://www.openstreetmap.org/${p.osm_type}/${p.osm_id}`,
      };
    });
  },
  async details(externalId) {
    if (!/^[NWR]\d{1,15}$/.test(externalId)) throw new HttpError(400, "Invalid OpenStreetMap id.");
    await usage("osm-nominatim-details");
    await politely();
    const url = new URL(`${BASE}/lookup`);
    for (const [k, v] of Object.entries({ osm_ids: externalId, format: "jsonv2", namedetails: "1", extratags: "1", "accept-language": "en" }))
      url.searchParams.set(k, v);
    const p = (await fetchJson<NominatimPlace[]>(url, { label: "OpenStreetMap" }))[0];
    if (!p) throw new HttpError(404, "OpenStreetMap returned nothing for this id.");
    const tags = p.extratags || {};
    const file = commonsFileFromTags(tags);
    const photos: Photo[] = await commonsPhotos(file ? [file] : []).catch(() => []);
    // OSM's wikipedia=en:Title tag gives a free, licensed description source.
    const wiki = tags.wikipedia?.match(/^(\w{2}):(.+)$/);
    const summary = wiki ? await wikipediaSummary(wiki[1], wiki[2]).catch(() => null) : null;
    if (!photos.length && summary?.image) photos.push(...(await commonsPhotos([summary.image]).catch(() => [])));
    const lat = Number(p.lat);
    const lng = Number(p.lon);
    const far = Math.hypot(lat - ALMATY.lat, lng - ALMATY.lng) > 0.5;
    const result: PlaceImport = {
      provider: "osm",
      externalId,
      name: nameOf(p),
      lat,
      lng,
      category: guessCategory(p.type, p.category, tags.tourism, tags.leisure, tags.natural, p.name),
      address: clean(p.display_name, 500),
      hours: clean(tags.opening_hours, 400),
      website: /^https:\/\//.test(tags.website || "") ? clean(tags.website, 800) : "",
      phone: clean(tags.phone || tags["contact:phone"], 100),
      description: summary?.extract || "",
      descriptionSourceUrl: summary?.url || `https://www.openstreetmap.org/${p.osm_type}/${p.osm_id}`,
      descriptionLicence: summary ? "CC BY-SA 4.0" : "ODbL",
      photos,
      attribution: `© OpenStreetMap contributors (ODbL)${summary ? ", Wikipedia (CC BY-SA 4.0)" : ""}${photos.length ? ", Wikimedia Commons" : ""}`,
      persisted: ["externalId", "name", "lat", "lng", "category", "address", "hours", "website", "phone", "description", "photos"],
      live: {},
    };
    if (far) result.address = result.address || "Almaty Region";
    return result;
  },
};
