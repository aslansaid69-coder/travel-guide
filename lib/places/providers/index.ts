import { HttpError } from "@/lib/hub/security";
import type { PlaceProvider, ProviderId } from "../types";
import { osm } from "./osm";
import { opentripmap } from "./opentripmap";
import { wikipedia } from "./wikipedia";

/** Registry of interchangeable, free place sources. Add a provider here to make it selectable. */
export const PROVIDERS: Record<ProviderId, PlaceProvider> = { osm, wikipedia, opentripmap };

export function configuredProviders() {
  return Object.values(PROVIDERS).filter((p) => p.configured());
}

/** PLACES_PROVIDER pins the default; otherwise OpenStreetMap. */
export function defaultProvider(): PlaceProvider {
  const pinned = process.env.PLACES_PROVIDER as ProviderId | undefined;
  if (pinned && PROVIDERS[pinned]?.configured()) return PROVIDERS[pinned];
  return osm;
}

export function provider(id: string): PlaceProvider {
  const p = PROVIDERS[id as ProviderId];
  if (!p) throw new HttpError(400, "Unknown place provider.");
  if (!p.configured()) throw new HttpError(503, `${p.label} is not configured on the server.`);
  return p;
}
