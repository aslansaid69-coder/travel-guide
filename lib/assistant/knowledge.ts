import "server-only";
import { travelTips } from "@/lib/travel-tips";
import { listCameras } from "@/lib/cameras/store";
import { database } from "@/lib/db";
import { getEvents } from "@/lib/events";
import { getWeather } from "@/lib/weather/read";
import { guideSchema } from "@/lib/platform/types";
import { knowledgeTopics, type PublicKnowledge } from "./knowledge-core";
/** Reads current public records on each question. No training, embeddings, API
 * key or copying of private bookings/messages/guide contacts is involved. */
export async function freshKnowledge(
  message: string,
): Promise<PublicKnowledge> {
  const topics = knowledgeTopics(message),
    data: PublicKnowledge = { unavailable: [] };
  const tipTerms = [
    /visa|passport|entry|виза|паспорт|кіру/i,
    /currency|tenge|exchange|валют|тенге|ақша/i,
    /transport|bus|metro|taxi|yandex|автобус|метро|такси|көлік/i,
    /sim|esim|mobile|сим|связь|байланыс/i,
    /safety|safe|безопас|қауіпсіз/i,
    /season|best time to visit|сезон|когда ехать|мезгіл/i,
    /food|eat|beshbarmak|vegetarian|еда|поесть|бешбармак|тағам/i,
  ];
  data.tips = travelTips.filter((_, i) => tipTerms[i].test(message));
  await Promise.all([
    topics.cameras
      ? listCameras()
          .then((rows) => {
            data.cameras = rows
              .filter((c) => !c.manualHidden && !c.blocked)
              .map((c) => ({
                name: c.name,
                status: c.status === "hidden" ? "offline" : c.status,
                checked: c.lastCheck,
              }));
          })
          .catch(() => {
            data.unavailable.push("cameras");
          })
      : null,
    topics.weather
      ? getWeather()
          .then((w) => {
            data.weather = w;
          })
          .catch(() => {
            data.unavailable.push("weather");
          })
      : null,
    topics.events
      ? getEvents()
          .then((e) => {
            data.events = e;
          })
          .catch(() => {
            data.unavailable.push("events");
          })
      : null,
    topics.guides
      ? database()`SELECT data,status FROM guides WHERE status='active' ORDER BY updated_at DESC LIMIT 50`
          .then((rows) => {
            data.guides = rows.flatMap((r) => {
              const g = guideSchema.safeParse({ ...r.data, status: r.status });
              return g.success
                ? [
                    {
                      id: g.data.id,
                      name: g.data.name,
                      languages: g.data.languages,
                      rate: g.data.rateMinor,
                      rateType: g.data.rateType,
                      currency: g.data.currency,
                    },
                  ]
                : [];
            });
          })
          .catch(() => {
            data.unavailable.push("guides");
          })
      : null,
  ]);
  return data;
}
