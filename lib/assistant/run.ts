import "server-only";
import { freshKnowledge } from "./knowledge";
import { activeKnowledge, knowledgeForPlaces, recordUnanswered } from "./teach-store";
import { answerIn, matchKnowledge, NO_INFO, NO_INFO_TOKEN } from "./teach";
import { knowledgeAnswer } from "./knowledge-core";
import {
  AiUnavailable,
  groqChat,
  aiConfigured,
  type ChatMessage,
} from "@/lib/ai/groq";
import { GROUNDING_RULES, type AssistantSettings } from "./settings";
import {
  bestFaq,
  detectLang,
  FAQ,
  rankPlaces,
  wantsPrice,
  type Lang,
} from "./faq";
import {
  estimateFor,
  entrancePrice,
  nameIn,
  placeFact,
  publishedPlaces,
} from "./tools";

export type AssistantEvent =
  | { type: "start"; conversationId: string }
  | { type: "text"; delta: string }
  | {
      type: "done";
      text: string;
      tools: string[];
      usage: { input: number; output: number };
    }
  | { type: "error"; message: string };

/**
 * Simple, free assistant: find matching places in OUR database (+ a price estimate when
 * asked), then one Groq (Llama) call grounded in that data. When the key is missing, the
 * free limit is hit or the call fails, a built-in FAQ answer is returned instead.
 */
export async function* runAssistant(opts: {
  history: { role: "user" | "assistant"; content: string }[];
  userText: string;
  lang: Lang;
  settings: AssistantSettings;
  conversationId?: string;
}): AsyncGenerator<AssistantEvent> {
  const lang = detectLang(opts.userText, opts.lang);
  const recent = [
    ...opts.history.slice(-2).map((m) => m.content),
    opts.userText,
  ].join(" ");
  let places: Awaited<ReturnType<typeof publishedPlaces>>;
  let estimate: Awaited<ReturnType<typeof estimateFor>> | null = null;
  try {
    const all = await publishedPlaces();
    places = rankPlaces(opts.userText, all, 5);
    if (!places.length) places = rankPlaces(recent, all, 3);
    if (places.length && wantsPrice(opts.userText)) {
      const adults = Number(
        opts.userText.match(
          /(\d{1,2})\s*(?:people|persons|adults|чел|взросл|адам)/i,
        )?.[1] || 2,
      );
      estimate = await estimateFor(
        places.slice(0, 3).map((p) => p.id),
        lang,
        Math.min(40, Math.max(1, adults)),
      ).catch(() => null);
    }
  } catch {
    places = [];
  }
  const used = ["search", ...(estimate ? ["estimate"] : [])];
  // Owner/admin-taught answers: matched by keywords/question, plus facts attached to matched places.
  const taughtAll = await activeKnowledge();
  const taught = matchKnowledge(opts.userText, taughtAll);
  const placeNotes = (await knowledgeForPlaces(places.slice(0, 3).map((p) => p.id))).filter(
    (k) => !taught.some((t) => t.id === k.id),
  );
  if (taught.length) used.push("taught");
  const noInfo = (): AssistantEvent[] => {
    void recordUnanswered(opts.userText, lang, opts.conversationId);
    return [
      { type: "text", delta: NO_INFO[lang] },
      { type: "done", text: NO_INFO[lang], tools: [...used, opts.settings.mode === "ai" && aiConfigured() ? "ai" : "current-site-bot", "no-info"], usage: { input: 0, output: 0 } },
    ];
  };

  const knowledge = await freshKnowledge(opts.userText);
  const currentAnswer = knowledgeAnswer(knowledge, lang);
  if (opts.settings.mode === "ai" && aiConfigured()) {
    const today = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
    const data = {
      places: places.map((p) => placeFact(p, lang)),
      tourEstimate: estimate,
      faq: FAQ.map((f) => f.answer[lang]),
      ownerAnswers: [...taught, ...placeNotes].map((k) => ({ question: k.question, answer: answerIn(k, lang), placeId: k.placeId })),
      currentSiteFacts: knowledge,
    };
    const messages: ChatMessage[] = [
      {
        role: "system",
        content: `${opts.settings.systemPrompt}\n${GROUNDING_RULES}\nToday in Almaty: ${today}. Reply in: ${lang === "ru" ? "Russian" : lang === "kk" ? "Kazakh" : "English"}.\nDATA (JSON, from our database; the only facts you may use):\n${JSON.stringify(data)}`,
      },
      ...opts.history.slice(-8).map((m): ChatMessage => ({
        role: m.role,
        content: m.content.slice(0, 1500),
      })),
      { role: "user", content: opts.userText },
    ];
    try {
      const r = await groqChat(messages, {
        maxTokens: 600,
        temperature: 0.3,
        timeoutMs: 15000,
      });
      if (r.text.includes(NO_INFO_TOKEN)) {
        for (const e of noInfo()) yield e;
        return;
      }
      yield { type: "text", delta: r.text };
      yield {
        type: "done",
        text: r.text,
        tools: [...used, "ai", r.provider],
        usage: r.usage,
      };
      return;
    } catch (error) {
      if (!(error instanceof AiUnavailable)) throw error;
      console.error("[assistant ai]", error.message);
      // fall through to the built-in answer
    }
  }
  const taughtText = [...taught, ...placeNotes].map((k) => answerIn(k, lang)).filter(Boolean).join("\n\n");
  const rest = fallbackAnswer(
    opts.userText,
    lang,
    currentAnswer && !estimate ? [] : places,
    estimate,
    !!currentAnswer || !!taughtText,
  );
  if (!taughtText && !currentAnswer && !rest) {
    for (const e of noInfo()) yield e;
    return;
  }
  const text = [
    taughtText,
    currentAnswer,
    rest,
  ]
    .filter(Boolean)
    .join("\n\n");
  yield { type: "text", delta: text };
  yield {
    type: "done",
    text,
    tools: [...used, "current-site-bot"],
    usage: { input: 0, output: 0 },
  };
}

function fallbackAnswer(
  message: string,
  lang: Lang,
  places: Awaited<ReturnType<typeof publishedPlaces>>,
  estimate: Awaited<ReturnType<typeof estimateFor>> | null,
  hasCurrentAnswer = false,
) {
  const parts: string[] = [];
  if (places.length) {
    const head = {
      en: "From our catalog:",
      ru: "Из нашего каталога:",
      kk: "Біздің каталогтан:",
    }[lang];
    const entry = { en: "entry", ru: "вход", kk: "кіру" }[lang];
    parts.push(
      head +
        "\n" +
        places
          .map(
            (p) =>
              `• ${nameIn(p, lang)} — ${((lang === "ru" && p.descriptionRu) || (lang === "kk" && p.descriptionKk) || p.description).slice(0, 260)}\n${entry}: ${localPrice(entrancePrice(p), lang)}${p.hours ? ` · ${p.hours}` : ""} · /places/${p.slug || p.id}`,
          )
          .join("\n"),
    );
  }
  if (estimate) {
    const label = {
      en: `Approximate tour for ${estimate.travellers}: ${estimate.approximateTotal} (${estimate.days} day(s), ≈ ${estimate.distanceKm} km). Final price may differ. Build it: ${estimate.bookAt}`,
      ru: `Примерная цена тура на ${estimate.travellers} чел.: ${estimate.approximateTotal} (${estimate.days} дн., ≈ ${estimate.distanceKm} км). Итог может отличаться. Собрать: ${estimate.bookAt}`,
      kk: `${estimate.travellers} адамға шамамен баға: ${estimate.approximateTotal} (${estimate.days} күн, ≈ ${estimate.distanceKm} км). Соңғы баға өзгеруі мүмкін: ${estimate.bookAt}`,
    }[lang];
    parts.push(label);
  }
  const faq = bestFaq(message);
  if (
    faq &&
    !(estimate && faq.id === "price") &&
    !(hasCurrentAnswer && ["weather", "guide"].includes(faq.id))
  )
    parts.push(faq.answer[lang]);
  return parts.length
    ? parts.join("\n\n")
    : hasCurrentAnswer
      ? ""
      : "";
}

const PRICE_WORDS: Record<Exclude<Lang, "en">, [string, string][]> = {
  ru: [
    ["price not found", "цена не найдена"],
    ["per person", "с человека"],
    ["per group", "за группу"],
    ["unofficial estimate", "неофициальная оценка"],
    ["free", "бесплатно"],
  ],
  kk: [
    ["price not found", "баға табылмады"],
    ["per person", "адам басына"],
    ["per group", "топқа"],
    ["unofficial estimate", "ресми емес баға"],
    ["free", "тегін"],
  ],
};
const localPrice = (text: string, lang: Lang) =>
  lang === "en"
    ? text
    : PRICE_WORDS[lang].reduce((t, [en, local]) => t.replace(en, local), text);
