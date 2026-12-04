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
import { geminiChat, geminiConfigured } from "@/lib/ai/gemini";
import { assistantTools } from "./gemini-tools";
import { detectIntent, SMALLTALK } from "./intent";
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
 * Travel assistant. Order of answers:
 * 1. greetings / thanks / bye → short friendly reply (no AI call needed);
 * 2. AI mode: Google Gemini (official SDK) with a system instruction and function calling into
 *    OUR database (places, tour estimate, guides, events) → Groq as a second free provider;
 * 3. built-in bot (FAQ + catalog + owner-taught answers) when AI is off, missing or rate-limited.
 * Off-topic questions get a polite redirect; travel questions we can't answer notify the team.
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
  let all: Awaited<ReturnType<typeof publishedPlaces>> = [];
  let places: Awaited<ReturnType<typeof publishedPlaces>>;
  let estimate: Awaited<ReturnType<typeof estimateFor>> | null = null;
  try {
    all = await publishedPlaces();
    places = rankPlaces(opts.userText, all, 5);
    if (!places.length) places = rankPlaces(recent, all, 3);
  } catch {
    places = [];
  }
  const intent = detectIntent(opts.userText, rankPlaces(opts.userText, all, 1).length > 0);
  const say = function* (text: string, tools: string[]): Generator<AssistantEvent> {
    yield { type: "text", delta: text };
    yield { type: "done", text, tools, usage: { input: 0, output: 0 } };
  };
  if (intent === "greeting" || intent === "thanks" || intent === "bye") {
    yield* say(SMALLTALK[intent][lang], ["smalltalk"]);
    return;
  }
  if (places.length && wantsPrice(opts.userText)) {
    const adults = Number(opts.userText.match(/(\d{1,2})\s*(?:people|persons|adults|чел|взросл|адам)/i)?.[1] || 2);
    estimate = await estimateFor(
      places.slice(0, 3).map((p) => p.id),
      lang,
      Math.min(40, Math.max(1, adults)),
    ).catch(() => null);
  }
  const used = ["search", ...(estimate ? ["estimate"] : [])];
  // Owner/admin-taught answers: matched by keywords/question, plus facts attached to matched places.
  const taughtAll = await activeKnowledge();
  const taught = matchKnowledge(opts.userText, taughtAll);
  const placeNotes = (await knowledgeForPlaces(places.slice(0, 3).map((p) => p.id))).filter(
    (k) => !taught.some((t) => t.id === k.id),
  );
  if (taught.length) used.push("taught");
  const aiOn = opts.settings.mode === "ai" && aiConfigured();
  const noInfo = (): AssistantEvent[] => {
    void recordUnanswered(opts.userText, lang, opts.conversationId);
    return [
      { type: "text", delta: NO_INFO[lang] },
      { type: "done", text: NO_INFO[lang], tools: [...used, aiOn ? "ai" : "current-site-bot", "no-info"], usage: { input: 0, output: 0 } },
    ];
  };

  const knowledge = await freshKnowledge(opts.userText);
  const currentAnswer = knowledgeAnswer(knowledge, lang);
  if (aiOn) {
    const today = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
    const context = {
      placeIndex: all.slice(0, 60).map((p) => ({ id: p.id, name: nameIn(p, lang), category: p.category, entrance: entrancePrice(p) })),
      matchedPlaces: places.map((p) => placeFact(p, lang)),
      tourEstimate: estimate,
      howTheSiteWorks: FAQ.filter((f) => ["book", "payment", "price", "guide", "contact"].includes(f.id)).map((f) => f.answer[lang]),
      ownerAnswers: [...taught, ...placeNotes].map((k) => ({ question: k.question, answer: answerIn(k, lang), placeId: k.placeId })),
      currentSiteFacts: knowledge,
    };
    const language = lang === "ru" ? "Russian" : lang === "kk" ? "Kazakh" : "English";
    const system = `${opts.settings.systemPrompt}\n${GROUNDING_RULES}\nToday in Almaty: ${today}. Reply in: ${language}.\nCONTEXT (JSON from our database):\n${JSON.stringify(context)}`;
    const history = opts.history.slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
    const finish = function* (text: string, tools: string[], usage: { input: number; output: number }): Generator<AssistantEvent> {
      if (text.includes(NO_INFO_TOKEN)) {
        yield* noInfo();
        return;
      }
      yield { type: "text", delta: text };
      yield { type: "done", text, tools, usage };
    };
    if (geminiConfigured()) {
      try {
        const r = await geminiChat({ system, history, user: opts.userText, tools: assistantTools(lang, all), temperature: 0.3, maxOutputTokens: 600 });
        yield* finish(r.text, [...used, "ai", "gemini", ...r.tools], r.usage);
        return;
      } catch (error) {
        if (!(error instanceof AiUnavailable)) throw error;
        console.error("[assistant gemini]", error.message);
      }
    }
    // Second free provider (Groq, OpenAI-compatible): same grounding, data injected instead of tools.
    try {
      const data = { ...context, places: places.length ? places.map((p) => placeFact(p, lang)) : all.slice(0, 8).map((p) => placeFact(p, lang)) };
      const messages: ChatMessage[] = [
        { role: "system", content: `${opts.settings.systemPrompt}\n${GROUNDING_RULES.replace(/Call search_places[^.]*\./, "Use the DATA below.")}\nToday in Almaty: ${today}. Reply in: ${language}.\nDATA (JSON, from our database; the only facts you may use):\n${JSON.stringify(data)}` },
        ...history.map((m): ChatMessage => ({ role: m.role, content: m.content })),
        { role: "user", content: opts.userText },
      ];
      const r = await groqChat(messages, { maxTokens: 600, temperature: 0.3, timeoutMs: 15000, only: ["groq"] });
      yield* finish(r.text, [...used, "ai", r.provider], r.usage);
      return;
    } catch (error) {
      if (!(error instanceof AiUnavailable)) throw error;
      if (!/not configured/.test(error.message)) console.error("[assistant groq]", error.message);
      // fall through to the built-in answer
    }
  }
  if (intent === "offtopic" && !taught.length && !currentAnswer && !estimate) {
    yield* say(SMALLTALK.offtopic[lang], ["current-site-bot", "offtopic"]);
    return;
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
