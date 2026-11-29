import { z } from "zod";

export type LatLng = { lat: number; lng: number };
export type RoadRoute = {
  source: "osrm";
  legs: { km: number; minutes: number }[];
  /** [lat, lng] pairs along the road, simplified, for the map polyline. */
  geometry: [number, number][];
};


const osrmSchema = z.object({
  code: z.literal("Ok"),
  routes: z
    .array(
      z.object({
        legs: z.array(z.object({ distance: z.number().nonnegative(), duration: z.number().nonnegative() })),
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])) }),
      }),
    )
    .min(1),
});

/** Parses an OSRM /route response; null when it is not a usable route for `stops` points. */
export function parseOsrm(body: unknown, stops: number): RoadRoute | null {
  const r = osrmSchema.safeParse(body);
  if (!r.success) return null;
  const route = r.data.routes[0];
  if (route.legs.length !== stops - 1) return null;
  return {
    source: "osrm",
    legs: route.legs.map((l) => ({ km: l.distance / 1000, minutes: l.duration / 60 })),
    geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
  };
}

