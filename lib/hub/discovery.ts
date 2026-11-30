import { z } from "zod";
import { fetchJson, guessCategory } from "@/lib/places/http";
import { km, centre } from "./core";
import { XMLParser } from "fast-xml-parser";
import { database } from "@/lib/db";
import { boundedBody } from "@/lib/updates/body";
import { itemSchema, type CatalogItem, type Rates } from "./types";
import { settings } from "./store";
export async function overpass(query: string) {
  const endpoints = process.env.OVERPASS_ENDPOINT
    ? [process.env.OVERPASS_ENDPOINT]
    : [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
      ];
  for (const endpoint of endpoints) {
    try {
      const url = new URL(endpoint);
      if (url.protocol !== "https:" || url.username || url.password)
        throw new Error("Invalid source");
      const response = await fetch(url, {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        headers: {
          Accept: "application/json",
          "User-Agent":
            "AlmatyTravelGuide/1.0 (+https://almaty-travel-guide.vercel.app)",
        },
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok) continue;
      const parsed = JSON.parse(await boundedBody(response, 1800000));
      if (Array.isArray(parsed.elements)) return parsed;
    } catch {
      /* Try the next independent public instance; keep last-good data if both fail. */
    }
  }
  throw new Error("Source OSM discovery is temporarily unavailable.");
}
async function discoverOpenStreetMap() {
  const conf = await settings();
  if (!conf.discoveryEnabled) return { items: [], disabled: true };
  const query =
    '[out:json][timeout:10];(nwr(around:4500,43.2389,76.8897)[tourism~"attraction|museum|viewpoint"][name];nwr(around:4500,43.2389,76.8897)[amenity~"restaurant|cafe"][name];nwr(around:4500,43.2389,76.8897)[shop~"mall|craft|souvenir"][name];nwr(around:4500,43.2389,76.8897)[leisure~"park|sports_centre|water_park"][name];nwr(around:4500,43.2389,76.8897)[natural=beach][name];);out center tags 80;';
  const parsed = await overpass(query);
  if (!Array.isArray(parsed.elements) || !parsed.elements.length)
    throw new Error(
      "Source OSM returned no places; existing catalog retained.",
    );
  const items: CatalogItem[] = [];
  for (const e of parsed.elements) {
    const t = e.tags || {},
      lat = e.lat ?? e.center?.lat,
      lng = e.lon ?? e.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const category =
      t.amenity === "restaurant"
        ? "restaurant"
        : t.amenity === "cafe"
          ? "cafe"
          : t.tourism === "museum"
            ? "museum"
            : t.tourism === "viewpoint"
              ? "viewpoint"
              : t.leisure === "park"
                ? "park"
                : t.natural === "beach"
                  ? "beach"
                  : t.shop
                    ? "shop"
                    : "activity";
    const id = `osm-${e.type}-${e.id}`,
      url = `https://www.openstreetmap.org/${e.type}/${e.id}`;
    const candidate = itemSchema.safeParse({
      id,
      name: t["name:en"] || t.name,
      nameRu: t["name:ru"] || t.name,
      description: `${category === "restaurant" ? "A restaurant" : category === "cafe" ? "A café" : "A local " + category} in Almaty. Discovered from OpenStreetMap; details need owner review.`,
      category,
      lat,
      lng,
      outdoor: !["restaurant", "cafe", "museum", "shop"].includes(category),
      hours: t.opening_hours || "",
      phone: t.phone || t["contact:phone"] || "",
      website: t.website || t["contact:website"] || "",
      source: "© OpenStreetMap contributors · ODbL",
      sourceUrl: url,
      osmId: `${e.type}/${e.id}`,
      closed: [t.disused, t.abandoned, t["disused:amenity"]].some(
        (v) => !!v && v !== "no",
      ),
      status: "pending",
      verifiedAt: new Date().toISOString(),
    });
    if (candidate.success) items.push(candidate.data);
  }
  if (!items.length)
    throw new Error(
      "Source OSM returned no valid places; existing catalog retained.",
    );
  const sql = database();
  await sql.transaction(
    items.map(
      (i) =>
        sql`INSERT INTO hub_catalog(id,data,status) VALUES(${i.id},${JSON.stringify(i)}::jsonb,'pending') ON CONFLICT(id) DO UPDATE SET data=CASE WHEN hub_catalog.status='pending' AND hub_catalog.owner_edited=false THEN EXCLUDED.data ELSE hub_catalog.data END,updated_at=CASE WHEN hub_catalog.status='pending' AND hub_catalog.owner_edited=false THEN now() ELSE hub_catalog.updated_at END`,
    ),
  );
  return { count: items.length, items };
}
/** Independent free fallback: geographic Wikipedia titles/coordinates only.
 * Drafts need owner review; existing/edited places are never replaced. */
export async function discoverOSM() {
  if (!(await settings()).discoveryEnabled)
    return { items: [], disabled: true, provider: "disabled" };
  try {
    return { ...(await discoverOpenStreetMap()), provider: "OpenStreetMap" };
  } catch {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    for (const [key, value] of Object.entries({
      action: "query",
      format: "json",
      list: "geosearch",
      gscoord: "43.2389|76.8897",
      gsradius: "4500",
      gslimit: "30",
    }))
      url.searchParams.set(key, value);
    const raw = await fetchJson<unknown>(url, {
      label: "Wikipedia discovery",
      maxBytes: 300000,
      signal: AbortSignal.timeout(8000),
    });
    const parsed = z
      .object({
        query: z.object({
          geosearch: z
            .array(
              z.object({
                pageid: z.number().int().positive(),
                title: z.string().min(1).max(180),
                lat: z.number().min(-90).max(90),
                lon: z.number().min(-180).max(180),
              }),
            )
            .max(50),
        }),
      })
      .parse(raw);
    const known =
      await database()`SELECT id,data->>'name' AS name,(data->>'lat')::float AS lat,(data->>'lng')::float AS lng FROM hub_catalog LIMIT 2000`;
    const items = parsed.query.geosearch
      .filter(
        (p) =>
          !/^Almaty$|timeline|history of|region/i.test(p.title) &&
          km(centre, { lat: p.lat, lng: p.lon }) <= 4.6,
      )
      .flatMap((p) => {
        const id = `wiki-${p.pageid}`;
        if (
          known.some(
            (k) =>
              k.id !== id &&
              (String(k.name).toLowerCase() === p.title.toLowerCase() ||
                km(
                  { lat: Number(k.lat), lng: Number(k.lng) },
                  { lat: p.lat, lng: p.lon },
                ) < 0.1),
          )
        )
          return [];
        const item = itemSchema.safeParse({
          id,
          name: p.title,
          category: guessCategory(p.title),
          lat: p.lat,
          lng: p.lon,
          status: "pending",
          description:
            "A nearby place indexed by Wikipedia. Visitor access, category, hours and prices need owner review.",
          source: "Wikipedia contributors · CC BY-SA 4.0",
          sourceUrl: `https://en.wikipedia.org/?curid=${p.pageid}`,
          verifiedAt: new Date().toISOString(),
        });
        return item.success ? [item.data] : [];
      });
    if (!items.length && !parsed.query.geosearch.length)
      throw new Error(
        "Source Wikipedia returned no geographic places; previous discovery retained.",
      );
    if (items.length)
      await database().transaction(
        items.map(
          (i) =>
            database()`INSERT INTO hub_catalog(id,data,status) VALUES(${i.id},${JSON.stringify(i)}::jsonb,'pending') ON CONFLICT(id) DO UPDATE SET data=CASE WHEN hub_catalog.status='pending' AND hub_catalog.owner_edited=false THEN EXCLUDED.data ELSE hub_catalog.data END,updated_at=CASE WHEN hub_catalog.status='pending' AND hub_catalog.owner_edited=false THEN now() ELSE hub_catalog.updated_at END`,
        ),
      );
    return {
      items,
      count: items.length,
      provider: "Wikipedia",
      warning:
        "OSM unavailable; independent geographic Wikipedia drafts used within 4.5 km. Nothing auto-published.",
    };
  }
}
export async function exchangeRates(): Promise<Rates> {
  const r = await fetch("https://nationalbank.kz/rss/rates_all.xml", {
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error("Source exchange rates unavailable.");
  const d = new XMLParser().parse(await boundedBody(r, 150000));
  const entries = d.rss?.channel?.item;
  if (!Array.isArray(entries))
    throw new Error("Source exchange response invalid.");
  const rates: Record<string, number> = { KZT: 1 };
  for (const e of entries) {
    const units = Number(e.quant || 1),
      value = Number(String(e.description).replace(",", "."));
    if (
      ["USD", "EUR", "GBP", "RUB"].includes(e.title) &&
      value > 0 &&
      units > 0
    )
      rates[e.title] = units / value;
  }
  if (Object.keys(rates).length < 4)
    throw new Error("Source exchange rates incomplete.");
  return {
    date: String(
      entries[0]?.pubDate ||
        d.rss?.channel?.pubDate ||
        new Date().toISOString().slice(0, 10),
    ),
    source: "National Bank of Kazakhstan",
    rates,
  };
}
export async function closureScan() {
  const sql = database();
  const rows =
    await sql`SELECT id,data FROM hub_catalog WHERE status='approved' AND data->>'osmId'<>'' LIMIT 100`;
  if (!rows.length) return { checked: 0, flagged: 0 };
  const ids = rows
    .map((r) => String(r.data.osmId))
    .filter((v) => /^(node|way|relation)\/\d+$/.test(v));
  if (!ids.length) return { checked: 0, flagged: 0 };
  const query = `[out:json][timeout:10];(${ids.map((id) => id.replace("/", "(") + ");").join("")});out tags;`;
  const d = await overpass(query);
  const flagged = d.elements.filter(
    (e: { tags: Record<string, string> }) =>
      e.tags &&
      [e.tags.disused, e.tags.abandoned, e.tags["disused:amenity"]].some(
        (v) => !!v && v !== "no",
      ),
  );
  // Hours/accessibility changes become independent OSM drafts, never overwrite owner text.
  let changes = 0;
  for (const e of d.elements) {
    const item = rows.find((r) => r.data.osmId === `${e.type}/${e.id}`);
    if (!item || !e.tags) continue;
    const current = itemSchema.parse(item.data),
      hours = String(e.tags.opening_hours || ""),
      accessibility = e.tags.wheelchair
        ? `Wheelchair: ${e.tags.wheelchair}; verify with the venue.`
        : current.accessibility;
    if (
      (hours && hours !== current.hours) ||
      accessibility !== current.accessibility
    ) {
      const checkedAt = new Date().toISOString(),
        evidence = {
          source: "© OpenStreetMap contributors",
          url: `https://www.openstreetmap.org/${e.type}/${e.id}`,
          checkedAt,
          confidence: 0.75,
          persistence: "licensed",
          licence: "ODbL 1.0",
        },
        id = `osm-recheck-${item.id}`;
      const draft = {
        id,
        query: "Weekly changes to " + current.name,
        item: {
          ...current,
          hours: hours || current.hours,
          accessibility,
          status: "pending",
        },
        fields: {
          hours: { value: hours || current.hours, evidence },
          accessibility: { value: accessibility, evidence },
        },
        price: current.price,
        warnings: [
          "Weekly source changes require owner review before publication.",
        ],
        status: "pending",
        createdAt: checkedAt,
      };
      await sql`INSERT INTO research_drafts(id,query,data,actor) VALUES(${id},${draft.query},${JSON.stringify(draft)}::jsonb,'weekly-osm') ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data,status='pending',updated_at=now()`;
      changes++;
    }
  }
  const conf = await settings();
  for (const e of flagged) {
    const id = rows.find((r) => r.data.osmId === `${e.type}/${e.id}`)?.id;
    if (!id) continue;
    await sql`UPDATE hub_catalog SET data=jsonb_set(data,'{closed}','true'::jsonb),status=CASE WHEN ${conf.hideClosed} THEN 'hidden' ELSE status END,updated_at=now() WHERE id=${id}`;
  }
  return { checked: ids.length, flagged: flagged.length, changes };
}
