import { z } from "zod";
import { normalizeEvent, type TravelEvent } from "./event-core";
import { visibleEvents } from "./event-view";
import { boundedBody } from "./updates/body";
import { robotsAllowed } from "./platform/research";

const host = "https://sxodim.com";
const agent =
  "AlmatyGuideResearchBot/2.0 (+https://almaty-travel-guide.vercel.app/credits)";
const structuredEvent = z.object({
  "@type": z.union([z.string(), z.array(z.string())]),
  name: z.string().trim().min(1).max(300),
  startDate: z.string(),
  endDate: z.string().optional(),
  eventStatus: z.string().optional(),
  location: z
    .object({
      address: z
        .union([
          z.string(),
          z.object({
            streetAddress: z.string().optional(),
            addressLocality: z.string().optional(),
          }),
        ])
        .optional(),
      name: z.string().optional(),
    })
    .optional(),
});
const letters: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
  ә: "a",
  ғ: "gh",
  қ: "q",
  ң: "ng",
  ө: "o",
  ұ: "u",
  ү: "u",
  һ: "h",
  і: "i",
};
export function englishEventText(text: string) {
  const words: Record<string, string> = {
    "Большой сольный импровизационный стендап-концерт":
      "Improvised stand-up show by",
    "Сольный концерт": "Solo concert",
    "Новогоднее путешествие для детей и\u00a0взрослых":
      "New Year family journey",
    "Стендап-концерт": "Stand-up",
    "Стендап-шоу": "Stand-up",
    Концерт: "Concert",
    концерт: "concert",
    "Музыкальный спектакль": "Musical theatre",
    Выставка: "Exhibition",
    Новогоднее: "New Year",
    спектакль: "theatre",
    "в Алматы": "in Almaty",
    "ул.": "St.",
    "пр.": "Ave.",
  };
  let value = text;
  for (const [ru, en] of Object.entries(words))
    value = value.replaceAll(ru, en);
  return value.replace(/[а-яёәғқңөұүһі]/gi, (c) => {
    const v = letters[c.toLowerCase()] ?? c;
    return c === c.toUpperCase() ? v.charAt(0).toUpperCase() + v.slice(1) : v;
  });
}
export function eventLinks(html: string) {
  return [
    ...new Set(
      [
        ...html.matchAll(
          /href=["'](https:\/\/sxodim\.com\/almaty\/event\/[a-z0-9-]+)["']/gi,
        ),
      ].map((m) => m[1]),
    ),
  ].slice(0, 10);
}
export function structuredEvents(
  html: string,
  url: string,
  now = new Date(),
): TravelEvent[] {
  if (!/^https:\/\/sxodim\.com\/almaty\/event\/[a-z0-9-]+$/.test(url))
    return [];
  const out: TravelEvent[] = [];
  const visit = (raw: unknown) => {
    if (Array.isArray(raw)) {
      raw.slice(0, 50).forEach(visit);
      return;
    }
    if (!raw || typeof raw !== "object") return;
    const obj = raw as Record<string, unknown>;
    if (obj["@graph"]) visit(obj["@graph"]);
    const value = structuredEvent.safeParse(raw);
    if (!value.success) return;
    const e = value.data;
    if (
      !(Array.isArray(e["@type"]) ? e["@type"] : [e["@type"]]).includes(
        "Event",
      ) ||
      /Cancelled|Postponed/.test(e.eventStatus || "")
    )
      return;
    const address = e.location?.address;
    const place =
      typeof address === "string"
        ? address
        : address?.streetAddress || e.location?.name || "Almaty";
    const category = /стендап|stand.?up/i.test(e.name)
      ? "Comedy"
      : /концерт|concert|music|festival/i.test(e.name)
        ? "Music"
        : /спектакль|theatre|театр/i.test(e.name)
          ? "Theatre"
          : /выставк|exhibition/i.test(e.name)
            ? "Exhibition"
            : "Local events";
    const normalized = normalizeEvent({
      id: `sxodim:${url.split("/").at(-1)}`,
      title: englishEventText(e.name),
      titleRu: e.name,
      startDate: e.startDate,
      endDate: e.endDate,
      place: englishEventText(place),
      category,
      description:
        "Check the original event listing for venue details, tickets and any schedule changes.",
      descriptionRu:
        "Проверьте место, билеты и изменения расписания в исходной афише.",
      sourceName: "Sxodim",
      sourceUrl: url,
      verifiedAt: now.toISOString(),
      image: "/images/panfilov.jpg",
      imageAlt: "Almaty city scenery, not an event photograph",
      imageLabel: "Almaty city scenery",
    });
    if (normalized) out.push(normalized);
  };
  for (const match of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      visit(JSON.parse(match[1]));
    } catch {
      /* A malformed script cannot turn article dates into event dates. */
    }
  }
  return visibleEvents(out, now);
}
/** Daily, bounded factual link index. No copied event prose, posters, ticket
 * prices or login-protected data. Fixed host, no redirects; robots is respected.
 * This is separate from owner-permission feeds and never claims a source licence.
 */
export async function fetchPublicEvents(
  fetcher: typeof fetch = fetch,
  now = new Date(),
) {
  let requests = 0;
  const read = async (url: string, max = 600000) => {
    requests++;
    const r = await fetcher(url, {
      headers: { "User-Agent": agent, Accept: "text/html,text/plain" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`Event source returned HTTP ${r.status}.`);
    return boundedBody(r, max);
  };
  const robots = await read(`${host}/robots.txt`, 100000);
  if (!robotsAllowed(robots, "/almaty"))
    throw new Error("Event source disallows index access.");
  const urls = eventLinks(await read(`${host}/almaty`)).filter((url) =>
    robotsAllowed(robots, new URL(url).pathname),
  );
  if (!urls.length)
    throw new Error("Event source has no readable public event links.");
  const events: TravelEvent[] = [];
  for (let i = 0; i < urls.length; i += 2) {
    const batch = await Promise.allSettled(
      urls
        .slice(i, i + 2)
        .map(async (url) => structuredEvents(await read(url), url, now)),
    );
    for (const r of batch)
      if (r.status === "fulfilled") events.push(...r.value);
  }
  if (!events.length)
    throw new Error(
      "Event source returned no future dated records; last good snapshot retained.",
    );
  return { events: visibleEvents(events, now), requests };
}
