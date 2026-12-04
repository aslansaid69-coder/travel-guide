import test from "node:test";
import { matchingTravelTips } from "../lib/travel-tips";
import assert from "node:assert/strict";
import { manualPlace, manualPlaceSchema } from "../lib/places/manual";
import {
  knowledgeAnswer,
  knowledgeTopics,
} from "../lib/assistant/knowledge-core";
import { parseWeather } from "../lib/weather/provider";
import { weatherAdvice } from "../lib/weather/advice";
import { weatherFixture, now } from "./fixtures/weather";
import { normalizeEvent } from "../lib/event-core";
import { bestFaq } from "../lib/assistant/faq";

test("manual places start pending with unknown prices; blank coordinates are rejected", () => {
  const raw = {
    name: "Owner's viewpoint",
    category: "viewpoint",
    lat: "43.25",
    lng: "76.95",
    region: "Almaty",
    city: "Almaty",
    description: "Owner verified view.",
  };
  const p = manualPlace(raw, "place-123", "owners-viewpoint");
  assert.equal(p.status, "pending");
  assert.equal(p.price, null);
  assert.equal(p.lat, 43.25);
  assert(!manualPlaceSchema.safeParse({ ...raw, lat: "" }).success);
  assert(!manualPlaceSchema.safeParse({ ...raw, lng: "181" }).success);
});
test("bot detects current information topics in English, Russian and Kazakh", () => {
  assert(knowledgeTopics("What should I wear? Weather today").weather);
  assert(knowledgeTopics("Погода и ближайшие события").events);
  assert(knowledgeTopics("Алдағы іс-шаралар").events);
  assert(knowledgeTopics("Какой гид свободен?").guides);
});
test("bot rechecks expiry and uses edited event details on the next answer", () => {
  const past = normalizeEvent({
    id: "past",
    title: "Old city run",
    startDate: "2026-11-15",
    place: "Almaty",
    category: "Local events",
    description: "Fixture factual listing",
    sourceName: "Official",
    sourceUrl: "https://example.test/old",
  })!;
  const future = normalizeEvent({
    id: "next",
    title: "New exhibition",
    startDate: "2026-12-02",
    place: "Almaty",
    category: "Local events",
    description: "Fixture factual listing",
    sourceName: "Official",
    sourceUrl: "https://example.test/new",
  })!;
  const at = new Date("2026-11-30T12:00:00Z");
  const answer = knowledgeAnswer(
    {
      events: { events: [past, future], fetchedAt: null, warnings: [] },
      unavailable: [],
    },
    "en",
    at,
  );
  assert(!answer.includes("Old city run"));
  assert(answer.includes("New exhibition"));
  const next = knowledgeAnswer(
    {
      events: {
        events: [{ ...future, title: "Owner corrected title" }],
        fetchedAt: null,
        warnings: [],
      },
      unavailable: [],
    },
    "en",
    at,
  );
  assert(next.includes("Owner corrected title"));
  assert(!next.includes("New exhibition"));
});
test("stale bot forecasts cannot offer today's clothing advice as current", () => {
  const w = parseWeather(weatherFixture(), now),
    advice = weatherAdvice(w, now);
  const fresh = knowledgeAnswer(
    {
      weather: {
        weather: w,
        advice,
        stale: false,
        lastUpdated: now.toISOString(),
      },
      unavailable: [],
    },
    "en",
    now,
  );
  assert(fresh.includes(advice.clothing[0]));
  const stale = knowledgeAnswer(
    {
      weather: {
        weather: w,
        advice,
        stale: true,
        lastUpdated: now.toISOString(),
      },
      unavailable: [],
    },
    "en",
    now,
  );
  assert(stale.includes("may be outdated"));
  assert(!stale.includes(advice.clothing[0]));
});
test("bot preserves guide price units and does not imply availability", () => {
  const answer = knowledgeAnswer(
    {
      guides: [
        {
          id: "guide-1",
          name: "Published Guide",
          languages: ["en"],
          rate: 500000,
          rateType: "hour",
          currency: "KZT",
        },
      ],
      unavailable: [],
    },
    "en",
  );
  assert(answer.includes("per hour"));
  assert(answer.includes("availability needs a date check"));
  const empty = knowledgeAnswer({ guides: [], unavailable: [] }, "en");
  assert(empty.includes("No guide is published"));
});
test("booking and payment bot answers describe the current builder and confirmed-only payment", () => {
  const book = bestFaq("How do I book?")!.answer.en;
  assert(book.includes("/build") && book.includes("prepayment"));
  const answer = bestFaq("How do I pay by card?")!.answer.en;
  assert(answer.includes("only after the payment is confirmed"));
  assert(answer.includes("Never send card numbers"));
  assert(!answer.includes("We accept bank cards"));
});

test("weather and simple questions do not accidentally match food or SIM advice", () => {
  assert.equal(matchingTravelTips("Weather today and what to wear?").length, 0);
  assert.equal(matchingTravelTips("A simple day plan").length, 0);
  assert.equal(
    matchingTravelTips("What food can I eat?")[0].title,
    "Come hungry",
  );
  assert.equal(
    matchingTravelTips("Where can I buy a SIM?")[0].title,
    "Stay connected",
  );
});
