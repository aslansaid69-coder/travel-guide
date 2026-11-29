import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { database } from "@/lib/db";

import { parseOsrm, type LatLng, type RoadRoute } from "./parse";

export type { LatLng, RoadRoute };
export const OSRM_ATTRIBUTION = "Road route © OSRM (project-osrm.org), data © OpenStreetMap contributors";
const ENDPOINT = process.env.OSRM_URL || "https://router.project-osrm.org";

/**
 * Driving route through `points` in order using the free public OSRM server
 * (fair use: cached 7 days, 4 s timeout). Returns null when the router is unavailable —
 * callers then fall back to straight-line (haversine) distance.
 */
export async function roadRoute(points: LatLng[]): Promise<RoadRoute | null> {
  if (points.length < 2 || points.length > 25) return null;
  const coords = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
  const key = "osrm:" + createHash("sha256").update(coords).digest("hex").slice(0, 40);
  const sql = database();
  try {
    const hit = await sql`SELECT data FROM hub_route_cache WHERE id=${key} AND expires_at>now()`;
    const cached = hit[0] ? parseCached(hit[0].data) : null;
    if (cached) return cached;
  } catch {
    // cache table unavailable: still try the router
  }
  try {
    const res = await fetch(`${ENDPOINT}/route/v1/driving/${coords}?overview=simplified&geometries=geojson`, {
      headers: { "User-Agent": "AlmatyTravelGuide/1.0 (tour price estimates)" },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const route = parseOsrm(await res.json(), points.length);
    if (!route) return null;
    await sql`INSERT INTO hub_route_cache(id,data,expires_at) VALUES(${key},${JSON.stringify(route)}::jsonb,now()+interval '7 days') ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data,expires_at=EXCLUDED.expires_at`.catch(
      () => undefined,
    );
    return route;
  } catch {
    return null;
  }
}

const cachedSchema = z.object({
  source: z.literal("osrm"),
  legs: z.array(z.object({ km: z.number(), minutes: z.number() })),
  geometry: z.array(z.tuple([z.number(), z.number()])),
});
const parseCached = (v: unknown): RoadRoute | null => {
  const r = cachedSchema.safeParse(v);
  return r.success ? r.data : null;
};
