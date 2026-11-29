import { OSRM_ATTRIBUTION, roadRoute } from "@/lib/routing/osrm";
import { catalog } from "./store";
import { HttpError } from "./security";
import { km } from "./core";
export type RouteResult = {
  estimated: boolean;
  source: string;
  /** [lng, lat] pairs along the route. */
  coordinates: number[][];
  legs: { distance: number; duration: number }[];
};
export async function routeFor(ids: string[]): Promise<RouteResult> {
  const items = await catalog(),
    stops = ids.map((id) => items.find((i) => i.id === id));
  if (stops.some((i) => !i))
    throw new HttpError(400, "Use approved catalog stops for routing.");
  const places = stops.filter((i): i is NonNullable<typeof i> => !!i);
  const fallback: RouteResult = {
    estimated: true,
    source:
      "Straight-line distance × 1.35 at 25 km/h; allow for traffic and mountain roads.",
    coordinates: places.map((p) => [p.lng, p.lat]),
    legs: places
      .slice(1)
      .map((p, i) => ({
        distance: km(places[i], p) * 1.35,
        duration: Math.ceil(((km(places[i], p) * 1.35) / 25) * 60) + 10,
      })),
  };
  const road = await roadRoute(places);
  if (!road) return fallback;
  return {
    estimated: false,
    source: `${OSRM_ATTRIBUTION}. Driving times exclude traffic.`,
    coordinates: road.geometry.map(([lat, lng]) => [lng, lat]),
    legs: road.legs.map((l) => ({ distance: l.km, duration: Math.ceil(l.minutes) })),
  };
}
