import * as SunCalc from "suncalc";
import { z } from "zod";
import { boundedBody } from "@/lib/updates/body";
import { localDay } from "./advice";
import type { WeatherData, WeatherHour } from "./types";

const details = z.object({
  air_temperature: z.number().min(-100).max(65),
  relative_humidity: z.number().min(0).max(100),
  wind_speed: z.number().min(0).max(150),
  apparent_air_temperature: z.number().min(-120).max(80).optional(),
  wind_speed_of_gust: z.number().min(0).max(200).optional(),
  ultraviolet_index_clear_sky: z.number().min(0).max(40).optional(),
});
const period = z.object({
  summary: z.object({ symbol_code: z.string() }),
  details: z
    .object({ precipitation_amount: z.number().min(0).max(1000).optional() })
    .passthrough(),
});
const schema = z.object({
  properties: z.object({
    meta: z.object({ updated_at: z.iso.datetime() }),
    timeseries: z
      .array(
        z.object({
          time: z.iso.datetime(),
          data: z.object({
            instant: z.object({ details }),
            next_1_hours: period.optional(),
            next_6_hours: period.optional(),
          }),
        }),
      )
      .min(24)
      .max(400),
  }),
});
export function metCondition(symbol: string) {
  if (symbol.includes("thunder")) return 95;
  if (symbol.includes("sleet")) return 67;
  if (symbol.includes("snow")) return symbol.includes("heavy") ? 75 : 73;
  if (symbol.includes("rain"))
    return symbol.includes("heavy") ? 65 : symbol.includes("light") ? 51 : 61;
  if (symbol.includes("fog")) return 45;
  if (symbol.startsWith("partlycloudy")) return 2;
  if (symbol.startsWith("cloudy")) return 3;
  if (symbol.startsWith("fair")) return 1;
  return 0;
}
export function parseMetWeather(raw: unknown, now = new Date()): WeatherData {
  const { properties: p } = schema.parse(raw);
  const age = now.valueOf() - Date.parse(p.meta.updated_at);
  if (age > 24 * 3600000 || age < -3600000)
    throw new Error("Weather model timestamp is not current.");
  const hourly: WeatherHour[] = p.timeseries.flatMap(({ time, data }) => {
    const block = data.next_1_hours || data.next_6_hours;
    if (!block || block.details.precipitation_amount === undefined) return [];
    const d = data.instant.details,
      seconds = Date.parse(time) / 1000;
    const wind = d.wind_speed * 3.6;
    // Apparent temperature is supplied where available; elsewhere use the
    // standard temperature/humidity/wind approximation and label it an estimate.
    const vapour =
      (d.relative_humidity / 100) *
      6.105 *
      Math.exp((17.27 * d.air_temperature) / (237.7 + d.air_temperature));
    return [
      {
        time: seconds,
        temperature: d.air_temperature,
        feelsLike:
          d.apparent_air_temperature ??
          d.air_temperature + 0.33 * vapour - 0.7 * d.wind_speed - 4,
        humidity: d.relative_humidity,
        wind,
        gust:
          d.wind_speed_of_gust === undefined
            ? null
            : d.wind_speed_of_gust * 3.6,
        uv: d.ultraviolet_index_clear_sky ?? null,
        rainChance: null,
        precipitation:
          block.details.precipitation_amount / (data.next_1_hours ? 1 : 6),
        intervalHours: data.next_1_hours ? 1 : 6,
        code: metCondition(block.summary.symbol_code),
        daylight:
          SunCalc.getPosition(new Date(time), 43.2389, 76.8897).altitude > 0,
      },
    ];
  });
  const current = hourly.reduce((a, b) =>
    Math.abs(a.time - now.valueOf() / 1000) <
    Math.abs(b.time - now.valueOf() / 1000)
      ? a
      : b,
  );
  if (Math.abs(current.time - now.valueOf() / 1000) > 7200)
    throw new Error("Weather forecast does not cover the current hour.");
  const daily = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${localDay(now.valueOf() / 1000)}T12:00:00+05:00`);
    d.setUTCDate(d.getUTCDate() + i);
    const date = localDay(d.valueOf() / 1000),
      hours = hourly.filter((h) => localDay(h.time) === date);
    if (!hours.length)
      throw new Error("Weather forecast does not cover seven local days.");
    const sun = SunCalc.getTimes(d, 43.2389, 76.8897, 0, 300);
    if (!sun.sunrise || !sun.sunset)
      throw new Error("Sun times unavailable for the city forecast.");
    const maximum = (values: (number | null)[]) =>
      values.some((v) => v !== null)
        ? Math.max(...values.filter((v): v is number => v !== null))
        : null;
    const wet = hours.filter((h) => h.code >= 45);
    return {
      date,
      min: Math.min(...hours.map((h) => h.temperature)),
      max: Math.max(...hours.map((h) => h.temperature)),
      code: (wet.length ? wet : hours).reduce((a, b) =>
        a.code > b.code ? a : b,
      ).code,
      rainChance: null,
      precipitation: hours.reduce(
        (n, h) => n + h.precipitation * (h.intervalHours || 1),
        0,
      ),
      wind: Math.max(...hours.map((h) => h.wind)),
      gust: maximum(hours.map((h) => h.gust)),
      uv: maximum(hours.map((h) => h.uv)),
      sunrise: sun.sunrise.valueOf() / 1000,
      sunset: sun.sunset.valueOf() / 1000,
    };
  });
  return {
    provider: "MET Norway",
    attributionUrl: "https://api.met.no/",
    fetchedAt: now.toISOString(),
    modelUpdatedAt: p.meta.updated_at,
    forecastNote:
      "City-centre forecast. Today's range covers remaining forecast hours. UV is a clear-sky estimate; rain probability and gusts may be unavailable. Sunrise and sunset calculated with SunCalc. Later precipitation is averaged over six-hour model intervals.",
    current,
    hourly,
    daily,
  };
}
export async function fetchMetWeather(fetcher: typeof fetch = fetch) {
  const response = await fetcher(
    "https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=43.2389&lon=76.8897",
    {
      headers: {
        "User-Agent":
          "AlmatyTravelGuide/1.0 https://almaty-travel-guide.vercel.app/credits",
        Accept: "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new Error(`Weather provider returned HTTP ${response.status}.`);
  return parseMetWeather(JSON.parse(await boundedBody(response, 500000)));
}
