/**
 * Owner/admin-taught knowledge ("train the bot") and the honest "no info" reply.
 * Pure functions (unit-tested); database access lives in teach-store.ts.
 */
import type { Lang } from "./faq";

export type KnowledgeEntry = {
  id: string;
  question: string;
  keywords: string;
  answer: Record<Lang, string>;
  placeId: string | null;
};

const STOP = new Set(
  "the and for are you what how can is in of to a an do does about with this that there have has where when which from your our its it".split(" ").concat(
    "как что где когда это для про есть или ли какой какая какие сколько можно нужно мне вы".split(" "),
  ),
);
export const tokens = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w));
const stem = (w: string) => w.slice(0, Math.max(4, w.length - 2));

/** Normalised form used to group repeated unanswered questions. */
export const normalizeQuestion = (s: string) => tokens(s).sort().join(" ").slice(0, 300);

/**
 * Best taught entries for a message: explicit keywords (comma separated, any language)
 * weigh most, then words of the example question. Returns at most `limit` entries.
 */
export function matchKnowledge(text: string, entries: KnowledgeEntry[], limit = 3): KnowledgeEntry[] {
  const lower = text.toLowerCase();
  const q = tokens(text).map(stem);
  if (!q.length && !lower.trim()) return [];
  const scored = entries.map((e) => {
    let s = 0;
    for (const k of e.keywords.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))
      if (k.length >= 3 && lower.includes(k)) s += 4;
    const words = new Set(tokens(e.question).map(stem));
    const hits = q.filter((w) => words.has(w)).length;
    if (words.size) s += (hits / words.size) * 4 + hits;
    return { e, s };
  });
  return scored
    .filter((x) => x.s >= 4)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.e);
}

export const answerIn = (e: KnowledgeEntry, lang: Lang) => e.answer[lang] || e.answer.en || e.answer.ru || e.answer.kk;

/** Marker the AI must return when DATA has no answer. */
export const NO_INFO_TOKEN = "[[NO_INFO]]";

export const NO_INFO: Record<Lang, string> = {
  en: "There is no information about that on our site yet. I've passed your question to our team, and the admin will add an answer soon. Meanwhile you can browse places at /explore or build a tour at /build.",
  ru: "Об этом на нашем сайте пока нет информации. Я передал ваш вопрос команде — администратор скоро добавит ответ. А пока можно посмотреть места в /explore или собрать тур в /build.",
  kk: "Бұл туралы сайтымызда әзірге ақпарат жоқ. Сұрағыңызды командаға жібердім — әкімші жақын арада жауап қосады. Әзірге /explore бетінде орындарды қарап, /build бетінде тур құрастыра аласыз.",
};
