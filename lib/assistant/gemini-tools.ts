import "server-only";
import { database } from "@/lib/db";
import { guideSchema } from "@/lib/platform/types";
import { upcomingEvents } from "@/lib/events-db/store";
import { getEvents } from "@/lib/events";
import { Type, type GeminiTool } from "@/lib/ai/gemini";
import { rankPlaces, type Lang } from "./faq";
import { estimateFor, kzt, placeFact, publishedPlaces } from "./tools";

type Place = Awaited<ReturnType<typeof publishedPlaces>>[number];

/** Function-calling tools: every answer about places, prices, guides and events comes from our database. */
export function assistantTools(lang: Lang, all: Place[]): GeminiTool[] {
  const ids = new Set(all.map((p) => p.id));
  return [
    {
      declaration: {
        name: "search_places",
        description: "Search our published places (Almaty and Almaty Region) by name, type or wish (e.g. 'lake', 'museum', 'with kids'). Returns facts incl. entrance price and links.",
        parameters: {
          type: Type.OBJECT,
          properties: { query: { type: Type.STRING, description: "What the traveller is looking for; empty for the most popular places." } },
        },
      },
      run: async (a) => {
        const q = String(a.query || "").slice(0, 200);
        const found = q ? rankPlaces(q, all, 6) : all.slice(0, 6);
        return { places: found.map((p) => placeFact(p, lang)), totalPlacesInCatalog: all.length };
      },
    },
    {
      declaration: {
        name: "estimate_tour",
        description: "Approximate price of a tour from our pricing engine (tickets, transport, guide, service fee). Use place ids from search_places or the place index.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            placeIds: { type: Type.ARRAY, items: { type: Type.STRING }, description: "1–4 place ids" },
            adults: { type: Type.INTEGER, description: "Number of adults (default 2)" },
          },
          required: ["placeIds"],
        },
      },
      run: async (a) => {
        const list = (Array.isArray(a.placeIds) ? a.placeIds : []).map(String).filter((id) => ids.has(id)).slice(0, 4);
        if (!list.length) return { error: "Unknown place ids. Call search_places first." };
        const adults = Math.min(40, Math.max(1, Number(a.adults) || 2));
        return estimateFor(list, lang, adults);
      },
    },
    {
      declaration: {
        name: "list_guides",
        description: "Our active guides with languages, specialties, rating and day rate. Optionally filter by language code (en, ru, kk, de, …).",
        parameters: { type: Type.OBJECT, properties: { language: { type: Type.STRING } } },
      },
      run: async (a) => {
        const rows = await database()`SELECT data,status FROM guides WHERE status='active' ORDER BY updated_at DESC LIMIT 30`;
        const want = String(a.language || "").toLowerCase().slice(0, 5);
        const guides = rows.flatMap((r) => {
          const g = guideSchema.safeParse({ ...(r.data as object), status: r.status });
          if (!g.success) return [];
          if (want && !g.data.languages.map((l) => l.toLowerCase()).includes(want)) return [];
          return [
            {
              name: g.data.name,
              languages: g.data.languages,
              specialties: g.data.specialties,
              rating: g.data.rating,
              rate: g.data.rateMinor ? `${kzt(g.data.rateMinor)} per ${g.data.rateType === "hour" ? "hour" : "day"}` : "rate not published",
              profile: `/guides/${g.data.id}`,
            },
          ];
        });
        return guides.length
          ? { guides, howToChoose: "Pick a date in /build to see only guides who are free that day." }
          : { guides: [], note: "No guide profiles are published right now. Travellers can still book at /build; the team assigns a guide." };
      },
    },
    {
      declaration: {
        name: "list_events",
        description: "Upcoming events in Almaty from our events list, soonest first.",
        parameters: { type: Type.OBJECT, properties: { days: { type: Type.INTEGER, description: "Only events in the next N days (default 30)" } } },
      },
      run: async (a) => {
        const days = Math.min(120, Math.max(1, Number(a.days) || 30));
        const until = Date.now() + days * 86400000;
        const list = (await upcomingEvents(40).catch(() => null)) ?? (await getEvents()).events;
        return {
          events: list
            .filter((e) => new Date(e.startDate.length === 10 ? `${e.startDate}T00:00:00+05:00` : e.startDate).getTime() <= until)
            .slice(0, 12)
            .map((e) => ({ title: lang === "ru" && e.titleRu ? e.titleRu : e.title, start: e.startDate, place: e.place, category: e.category, price: e.priceText ?? "see the listing", link: e.sourceUrl })),
          allEvents: "/events",
        };
      },
    },
  ];
}
