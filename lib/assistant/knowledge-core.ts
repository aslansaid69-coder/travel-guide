import type { Lang } from "./faq";
import type { TravelEvent } from "@/lib/event-core";
import { visibleEvents } from "@/lib/event-view";
import type { WeatherAdvice, WeatherData } from "@/lib/weather/types";
export function knowledgeTopics(text: string) {
  return {
    weather:
      /\b(?:weather|forecast|wear|rain(?:ing|y)?|snow(?:ing|y)?|temperature|cold|hot)\b|погод|прогноз|одет|дожд|снег(?!оход)|ауа рай|киім/i.test(
        text,
      ),
    events:
      /event|festival|concert|what.s on|событ|мероприят|концерт|фестив|афиша|іс.шара/i.test(
        text,
      ),
    guides: /guide|гид|экскурсовод|нұсқаушы/i.test(text),
    cameras: /camera|webcam|live view|камер|вебкам/i.test(text),
  };
}
export type PublicKnowledge = {
  weather?: {
    weather: WeatherData | null;
    advice: WeatherAdvice | null;
    stale: boolean;
    lastUpdated: string | null;
  };
  events?: {
    events: TravelEvent[];
    fetchedAt: string | null;
    warnings: string[];
  };
  guides?: {
    id: string;
    name: string;
    languages: string[];
    rate: number;
    rateType: "day" | "hour" | "tour";
    currency: string;
  }[];
  tips?: { title: string; text: string; url: string }[];
  cameras?: { name: string; status: string; checked: string | null }[];
  unavailable: string[];
};
const pick = (lang: Lang, en: string, ru: string, kk: string) =>
  ({ en, ru, kk })[lang];
export function knowledgeAnswer(
  data: PublicKnowledge,
  lang: Lang,
  now = new Date(),
) {
  const parts: string[] = [];
  if (data.weather) {
    const w = data.weather.weather,
      updated = data.weather.lastUpdated;
    if (w) {
      const h = w.current;
      const stamp = new Date(h.time * 1000).toLocaleString(
        lang === "en" ? "en-GB" : lang === "ru" ? "ru-RU" : "kk-KZ",
        { timeZone: "Asia/Almaty", dateStyle: "medium", timeStyle: "short" },
      );
      parts.push(
        `${pick(lang, "Almaty city-centre forecast", "Прогноз для центра Алматы", "Алматы орталығының болжамы")} · ${stamp}\n${Math.round(h.temperature)}°C · ${pick(lang, "feels like", "ощущается", "сезіледі")} ${Math.round(h.feelsLike)}°C · ${pick(lang, "wind", "ветер", "жел")} ${Math.round(h.wind)} km/h · ${pick(lang, "humidity", "влажность", "ылғалдылық")} ${Math.round(h.humidity)}%.`,
      );
      const localDate = new Date(now.valueOf() + 5 * 3600000)
        .toISOString()
        .slice(0, 10);
      if (!data.weather.stale && data.weather.advice?.date === localDate) {
        if (lang === "en")
          parts.push(
            data.weather.advice.clothing.join(" "),
            ...data.weather.advice.cautions,
          );
        else
          parts.push(
            h.feelsLike < 12
              ? pick(
                  lang,
                  "",
                  "Возьмите тёплую куртку, несколько слоёв одежды и удобную обувь с хорошим сцеплением.",
                  "Жылы күрте, бірнеше қабат киім және табаны таймайтын аяқкиім алыңыз.",
                )
              : pick(
                  lang,
                  "",
                  "Наденьте удобную обувь и возьмите лёгкую куртку; в горах холоднее.",
                  "Ыңғайлы аяқкиім киіп, жеңіл күрте алыңыз; тауда салқынырақ.",
                ),
          );
        if (lang !== "en" && data.weather.advice.cautions.length)
          parts.push(
            pick(
              lang,
              "",
              "Есть погодные риски: проверьте предупреждения в блоке погоды на главной странице.",
              "Ауа райына байланысты қауіп бар: басты беттегі ескертулерді тексеріңіз.",
            ),
          );
      }
      if (data.weather.stale || !w.daily.some((d) => d.date === localDate))
        parts.push(
          pick(
            lang,
            "This saved forecast may be outdated. Check a fresh forecast before travelling.",
            "Сохранённый прогноз мог устареть. Проверьте свежий прогноз перед поездкой.",
            "Сақталған болжам ескіруі мүмкін. Жолға шығарда жаңасын тексеріңіз.",
          ),
        );
      parts.push(
        `${pick(lang, "Source", "Источник", "Дереккөз")}: ${w.provider} · ${pick(lang, "saved", "сохранён", "сақталды")} ${updated ? new Date(updated).toLocaleString(lang === "en" ? "en-GB" : lang === "ru" ? "ru-RU" : "kk-KZ", { timeZone: "Asia/Almaty", dateStyle: "medium", timeStyle: "short" }) : pick(lang, "time unavailable", "время неизвестно", "уақыты белгісіз")}. /#live`,
      );
    } else
      parts.push(
        pick(
          lang,
          "Fresh weather data is unavailable. Check the weather block for the last update.",
          "Свежий прогноз недоступен. Проверьте время обновления на главной странице.",
          "Жаңа болжам қолжетімсіз. Басты беттегі жаңарту уақытын қараңыз.",
        ),
      );
  }
  if (data.events) {
    // Expiry is checked again at answer time, even if an upstream snapshot is old.
    const events = visibleEvents(data.events.events, now).slice(0, 5);
    parts.push(
      events.length
        ? pick(
            lang,
            "Upcoming & happening now:",
            "Ближайшие события:",
            "Алдағы іс-шаралар:",
          ) +
            "\n" +
            events
              .map(
                (e) =>
                  `• ${lang === "ru" && e.titleRu ? e.titleRu : e.title} · ${e.startDate.slice(0, 10)} · ${e.place}\n${e.sourceUrl}`,
              )
              .join("\n")
        : pick(
            lang,
            "No dated upcoming events are currently available. I will use the next successful daily update.",
            "Сейчас нет доступных датированных событий. Данные появятся после следующего успешного обновления.",
            "Қазір күні белгіленген іс-шаралар жоқ. Келесі сәтті жаңартудан кейін көрсетіледі.",
          ),
    );
    parts.push(
      pick(
        lang,
        "Confirm times and tickets with the original organiser. /#events",
        "Время и билеты уточняйте у организатора. /#events",
        "Уақыт пен билетті ұйымдастырушыдан нақтылаңыз. /#events",
      ),
    );
    if (data.events.warnings.length)
      parts.push(
        pick(
          lang,
          "A source is unavailable; these are retained, still-dated listings.",
          "Источник недоступен; показаны сохранённые актуальные по дате записи.",
          "Дереккөз қолжетімсіз; мерзімі өтпеген сақталған жазбалар көрсетілген.",
        ),
      );
  }
  if (data.guides)
    parts.push(
      data.guides.length
        ? pick(
            lang,
            "Published guides (availability needs a date check):",
            "Опубликованные гиды (свободные даты нужно проверить):",
            "Жарияланған гидтер (бос күндерді тексеру қажет):",
          ) +
            "\n" +
            data.guides
              .slice(0, 5)
              .map(
                (g) =>
                  `• ${g.name} · ${g.languages.join(", ")} · ${g.rate > 0 ? `${(g.rate / 100).toLocaleString()} ${g.currency} ${g.rateType === "hour" ? pick(lang, "per hour", "в час", "сағатына") : g.rateType === "tour" ? pick(lang, "per tour", "за тур", "тур үшін") : pick(lang, "per day", "в день", "күніне")}` : pick(lang, "ask the team for a rate", "ставку уточните у команды", "бағасын командадан сұраңыз")} · /guides/${g.id}`,
              )
              .join("\n")
        : pick(
            lang,
            "No guide is published yet. Send your itinerary to our team; we will check a suitable guide and confirm the rate. /plan",
            "Пока нет опубликованных гидов. Отправьте маршрут команде — подберём гида и подтвердим цену. /plan",
            "Әзірге жарияланған гид жоқ. Жоспарыңызды командаға жіберіңіз — гид пен бағасын нақтылаймыз. /plan",
          ),
    );
  if (data.tips?.length)
    parts.push(
      pick(
        lang,
        "From the current English travel guide:",
        "Из актуального англоязычного путеводителя:",
        "Ағымдағы ағылшынша саяхат нұсқаулығынан:",
      ) +
        "\n" +
        data.tips.map((t) => `${t.title}: ${t.text}\n${t.url}`).join("\n\n"),
    );
  if (data.cameras)
    parts.push(
      data.cameras.length
        ? pick(
            lang,
            "Latest camera checks (not a guarantee of playback):",
            "Последние проверки камер (воспроизведение не гарантировано):",
            "Камералардың соңғы тексерісі (ойнатуға кепілдік емес):",
          ) +
            "\n" +
            data.cameras
              .map(
                (c) =>
                  `• ${c.name}: ${c.status} · ${c.checked || pick(lang, "not checked", "не проверено", "тексерілмеген")}`,
              )
              .join("\n") +
            "\n/#live"
        : pick(
            lang,
            "No public cameras are enabled.",
            "Публичные камеры не включены.",
            "Ашық камералар қосылмаған.",
          ),
    );
  if (data.unavailable.length)
    parts.push(
      pick(
        lang,
        "Some live information is temporarily unavailable. Ask the team through your itinerary. /plan",
        "Часть данных временно недоступна. Напишите команде через маршрут. /plan",
        "Кейбір дерек уақытша қолжетімсіз. Жоспар арқылы командаға жазыңыз. /plan",
      ),
    );
  return parts.filter(Boolean).join("\n\n");
}
