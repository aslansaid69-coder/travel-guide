import test from "node:test";
import assert from "node:assert/strict";
import { visibleEvents } from "../lib/event-view";
import { normalizeEvent } from "../lib/event-core";
import {
  structuredEvents,
  eventLinks,
  fetchPublicEvents,
} from "../lib/public-events";
import { parseMetWeather } from "../lib/weather/met-no";
import { weatherAdvice } from "../lib/weather/advice";
import { restoreTourDraft, plannerHandoff } from "../lib/client/tour-draft";
import seed from "../data/events.json";
const now = new Date("2026-11-30T06:00:00Z");
const event = normalizeEvent(seed[0])!;
test("City Run and expired timed events never appear in the upcoming window", () => {
  const records = [
    event,
    { ...event, id: "past", startDate: "2026-11-30T10:00:00+05:00" },
    { ...event, id: "today", startDate: "2026-11-30", endDate: undefined },
    { ...event, id: "ongoing", startDate: "2026-11-29", endDate: "2026-12-01" },
  ];
  assert.deepEqual(
    visibleEvents(records, now).map((e) => e.id),
    ["ongoing", "today"],
  );
  assert.deepEqual(
    visibleEvents(
      [{ ...event, startDate: "2026-11-30" }],
      new Date("2026-11-30T19:00:00Z"),
    ),
    [],
  );
});
const url = "https://sxodim.com/almaty/event/local-music";
const ld = (obj: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(obj)}</script>`;
const publicEvent = {
  "@type": "Event",
  name: "Концерт Test",
  startDate: "2026-12-05T19:00:00+05:00",
  description: "Do not copy this prose",
  image: "https://sxodim.com/poster.jpg",
  location: { address: { streetAddress: "Almaty Arena" } },
};
test("public event discovery requires Event dates and uses its own copy and local licensed image", () => {
  const events = structuredEvents(
    ld({
      "@graph": [
        {
          "@type": "Article",
          name: "Not an event",
          datePublished: "2026-12-05",
        },
        publicEvent,
      ],
    }),
    url,
    now,
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].title, "Concert Test");
  assert.equal(events[0].sourceUrl, url);
  assert.match(events[0].image, /^\/images\/events\/music-[1-3]\.webp$/, "concerts get music artwork, not a church photo");
  assert.ok(!events[0].description.includes("Do not copy"));
  assert.deepEqual(
    structuredEvents(
      ld({ ...publicEvent, eventStatus: "https://schema.org/EventCancelled" }),
      url,
      now,
    ),
    [],
  );
  assert.deepEqual(
    structuredEvents(ld(publicEvent), "https://evil.example/event", now),
    [],
  );
  assert.deepEqual(
    eventLinks(
      `<a href="https://evil.example/almaty/event/one">x</a><a href="${url}">ok</a><a href="${url}">duplicate</a>`,
    ),
    [url],
  );
});
test("blocked event crawls stop before reading the index, preserving the worker's last good snapshot", async () => {
  let calls = 0;
  const fake = (async () => {
    calls++;
    return new Response("User-agent: *\nDisallow: /");
  }) as typeof fetch;
  await assert.rejects(fetchPublicEvents(fake, now), /disallows/);
  assert.equal(calls, 1);
});
function metFixture() {
  return {
    properties: {
      meta: { updated_at: now.toISOString() },
      timeseries: Array.from({ length: 8 * 24 }, (_, i) => ({
        time: new Date(now.valueOf() + i * 3600000).toISOString(),
        data: {
          instant: {
            details: {
              air_temperature: 5,
              relative_humidity: 85,
              wind_speed: 10,
              apparent_air_temperature: 1,
            },
          },
          next_1_hours: {
            summary: { symbol_code: "lightrain" },
            details: { precipitation_amount: 2 },
          },
        },
      })),
    },
  };
}
test("free MET forecast converts wind units and leaves absent probability/UV/gusts unknown", () => {
  const w = parseMetWeather(metFixture(), now);
  assert.equal(w.provider, "MET Norway");
  assert.equal(w.daily.length, 7);
  assert.equal(w.current.wind, 36);
  assert.equal(w.current.rainChance, null);
  assert.equal(w.current.gust, null);
  assert.equal(w.current.uv, null);
  assert.ok(w.daily[0].sunrise < w.daily[0].sunset);
  assert.ok(w.daily.every((d) => d.min <= d.max));
  const advice = weatherAdvice(w, now);
  assert.ok(advice.clothing.some((s) => s.includes("waterproof")));
  assert.ok(advice.clothing.some((s) => s.includes("windproof")));
  assert.equal(advice.outdoorWindow, null);
  const stale = metFixture();
  stale.properties.meta.updated_at = "2026-11-25T00:00:00Z";
  assert.throws(() => parseMetWeather(stale, now), /timestamp/);
});
test("a corrupted or expired tour draft cannot empty the catalog or submit invalid travellers", () => {
  const restored = restoreTourDraft(
    {
      ids: ["a", "a", "hidden", "b"],
      adults: 2,
      children: 1,
      startDate: "2020-01-01",
      guideId: "",
    },
    ["a", "b"],
    6,
    "2026-11-30",
  );
  assert.deepEqual(restored.ids, ["a", "b"]);
  assert.equal(restored.startDate, "");
  assert.equal(
    restoreTourDraft({ ids: [], adults: 99 }, ["a"], 6, "2026-11-30").adults,
    2,
  );
  const link = new URL(
    plannerHandoff({ ...restored, startDate: "2026-12-10" }),
    "https://example.test",
  );
  assert.equal(link.searchParams.get("places"), "a,b");
  assert.equal(link.searchParams.get("date"), "2026-12-10");
  assert.equal(link.searchParams.get("children"), "1");
});
