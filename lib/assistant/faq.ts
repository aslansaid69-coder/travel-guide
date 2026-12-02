/**
 * Built-in answers used as AI context and as the fallback when the free AI is
 * missing or over its limit — so the chat never breaks. Pure (unit-tested).
 */
export type Lang = "en" | "ru" | "kk";
type Text = Record<Lang, string>;
export type FaqEntry = { id: string; keywords: string[]; answer: Text };

export const FAQ: FaqEntry[] = [
  {
    id: "hello",
    keywords: [
      "hello",
      "who are you",
      "your name",
      "привет",
      "кто ты",
      "сәлем",
    ],
    answer: {
      en: "I’m Almaty with Love, your site bot. I read current published places, prices, guides, weather and events. Ask a question, or send a plan through /plan to talk with our human team.",
      ru: "Я Almaty with Love, бот сайта. Читаю актуальные опубликованные места, цены, гидов, погоду и события. Через /plan можно написать команде.",
      kk: "Мен Almaty with Love сайт ботымын. Жарияланған орындар, бағалар, гидтер, ауа райы және іс-шараларды оқимын. /plan арқылы командаға жаза аласыз.",
    },
  },
  {
    id: "book",
    keywords: [
      "book",
      "booking",
      "reserve",
      "how to book",
      "how do i book",
      "забронир",
      "бронь",
      "заказать",
      "оформить тур",
      "брондау",
      "тапсырыс",
    ],
    answer: {
      en: "Open /build, select places and travellers, then choose “Request this trip”. Send your contact details to open a private conversation. The team confirms availability, sends a quote and agrees payment with you. A request is not a confirmed booking.",
      ru: "Откройте /build, выберите места и гостей и отправьте заявку. Откроется личный чат с командой: согласуйте маршрут, итоговую цену и оплату. Заявка ещё не подтверждает бронь.",
      kk: "/build бетінен орындар мен адам санын таңдап, өтінім жіберіңіз. Жеке чатта команда маршрут, баға және төлемді келіседі. Өтінім броньды растамайды.",
    },
  },
  {
    id: "price",
    keywords: [
      "price",
      "cost",
      "how much",
      "expensive",
      "цена",
      "стоим",
      "сколько",
      "дорого",
      "баға",
      "қанша",
      "құны",
    ],
    answer: {
      en: "Tour prices are approximate: entrance tickets × people + distance × price per km + guide day rate × days + a service fee. The builder (/build) shows the exact breakdown instantly. The final amount may differ.",
      ru: "Цена тура ориентировочная: билеты × количество людей + расстояние × цена за км + ставка гида × дни + сервисный сбор. Точную разбивку сразу показывает конструктор (/build). Итог может отличаться.",
      kk: "Тур бағасы шамамен: билеттер × адам саны + қашықтық × км бағасы + гид ставкасы × күн + қызмет ақысы. Толық есепті /build беті бірден көрсетеді. Соңғы сома өзгеруі мүмкін.",
    },
  },
  {
    id: "payment",
    keywords: [
      "pay",
      "payment",
      "card",
      "refund",
      "оплат",
      "карт",
      "возврат",
      "деньги",
      "төле",
      "карта",
      "қайтару",
    ],
    answer: {
      en: "Agree payment with the team in your private trip conversation. After approving the final quote, choose pay on arrival if offered. The owner records cash or a bank transfer only after verifying receipt. Never send card numbers, CVV codes or passwords. This site does not move money for offline payments; bank fees may apply.",
      ru: "Согласуйте оплату с командой в личном чате поездки. После одобрения цены выберите оплату при встрече, если она доступна. Владелец отмечает наличные или перевод только после проверки получения. Не отправляйте данные карты, CVV и пароли. Возможны комиссии банка.",
      kk: "Төлемді жеке чатта командамен келісіңіз. Бағаны мақұлдаған соң, қолжетімді болса, кездескенде төлеуді таңдаңыз. Иесі ақшаның түскенін тексеріп тіркейді. Карта деректерін, CVV не құпиясөз жібермеңіз. Банк комиссиясы болуы мүмкін.",
    },
  },
  {
    id: "guide",
    keywords: ["guide", "гид", "экскурсовод", "language", "язык", "тіл"],
    answer: {
      en: "Our guides are local, with their languages, regions and day rate on /guides. In the builder pick a date and we show only guides who are free and cover your route.",
      ru: "Наши гиды — местные; языки, регионы и ставка указаны на /guides. В конструкторе выберите дату — покажем только свободных гидов для вашего маршрута.",
      kk: "Біздің гидтер — жергілікті; тілдері, аймақтары мен ставкасы /guides бетінде. Құрастырушыда күнді таңдасаңыз, бос гидтерді ғана көрсетеміз.",
    },
  },
  {
    id: "weather",
    keywords: [
      "weather",
      "season",
      "when",
      "winter",
      "summer",
      "погода",
      "сезон",
      "когда",
      "зима",
      "лето",
      "ауа",
      "қашан",
      "қыс",
      "жаз",
    ],
    answer: {
      en: "Mountain lakes and canyons are best from May to October; Shymbulak is for skiing from December to March. Mountain weather changes fast — bring layers.",
      ru: "Горные озёра и каньоны лучше всего с мая по октябрь; Шымбулак — лыжи с декабря по март. В горах погода меняется быстро — возьмите тёплую одежду.",
      kk: "Тау көлдері мен шатқалдарға мамыр–қазан айлары қолайлы; Шымбұлақ — желтоқсан–наурыз шаңғы. Тауда ауа райы тез өзгереді.",
    },
  },
  {
    id: "contact",
    keywords: [
      "contact",
      "phone",
      "whatsapp",
      "email",
      "help",
      "контакт",
      "телефон",
      "почта",
      "помощь",
      "байланыс",
      "көмек",
    ],
    answer: {
      en: "Open /plan and send your itinerary to start a private conversation with our team. Keep the private link to return to messages. In an emergency call 112.",
      ru: "Откройте /plan и отправьте маршрут: появится личный чат с командой. Сохраните приватную ссылку. В экстренной ситуации звоните 112.",
      kk: "/plan арқылы жоспар жіберіп, командамен жеке чат ашыңыз. Жеке сілтемені сақтаңыз. Төтенше жағдайда 112.",
    },
  },
];

const KAZAKH = /[әғқңөұүһі]/i;
const CYRILLIC = /[а-яё]/i;
/** Language of the traveller's message (falls back to the interface language). */
export function detectLang(text: string, fallback: Lang): Lang {
  if (KAZAKH.test(text)) return "kk";
  if (CYRILLIC.test(text)) return fallback === "kk" ? "kk" : "ru";
  if (/[a-z]{3,}/i.test(text)) return "en";
  return fallback;
}

export function bestFaq(text: string): FaqEntry | null {
  const t = text.toLowerCase();
  let best: FaqEntry | null = null;
  let score = 0;
  for (const f of FAQ) {
    const s = f.keywords.reduce(
      (a, k) => a + (t.includes(k) ? k.length : 0),
      0,
    );
    if (s > score) [best, score] = [f, s];
  }
  return best;
}

export const wantsPrice = (text: string) =>
  /price|cost|how much|budget|цен|стоим|сколько|бюджет|баға|қанша|құны/i.test(
    text,
  );

export type Searchable = {
  id: string;
  name: string;
  nameRu: string;
  nameKk: string;
  category: string;
  description: string;
};
/** Everyday words that must never select a place by themselves ("can" ≠ "Canyon"). */
const STOP = new Set(
  "can could would will the and for with you your are how what when where which who why there their this that from have has any some want need near about into get see let our its was were does did one two lot much many very also just like rent buy shop ".concat(
    "как что где когда это для есть или там тут мне нам вам все она они его ещё еще можно нужно хочу хотим какой какая какие сколько очень ",
    "қалай қайда бар жоқ үшін және мен сен біз сіз осы ол",
  ).split(/\s+/).filter(Boolean),
);
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w));

/** Places whose names (all languages), category or description match the message. */
export function rankPlaces<T extends Searchable>(
  text: string,
  places: T[],
  limit = 5,
): T[] {
  const q = words(text);
  if (!q.length) return [];
  const scored = places.map((p) => {
    const names = words(`${p.name} ${p.nameRu} ${p.nameKk}`);
    const rest = words(`${p.category} ${p.description}`);
    let s = 0;
    for (const w of q) {
      const stem = w.slice(0, Math.max(4, w.length - 2));
      // 3-letter words must match a whole word; longer ones may match a word start (stems/inflections).
      const hit = (n: string) => (w.length < 4 ? n === w : n.startsWith(stem));
      if (names.some(hit)) s += 5;
      else if (rest.some(hit)) s += 1;
    }
    return { p, s };
  });
  return scored
    .filter((x) => x.s >= 2)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}

export const NO_ANSWER: Text = {
  en: "I can help with places in Almaty, approximate tour prices, guides and booking. Try “Big Almaty Lake price” or open /build to plan a tour.",
  ru: "Я помогу с местами Алматы, примерной ценой тура, гидами и бронированием. Спросите, например, «сколько стоит Большое Алматинское озеро», или откройте /build.",
  kk: "Алматы орындары, тур бағасы, гидтер және брондау бойынша көмектесемін. Мысалы, «Үлкен Алматы көлі бағасы» деп сұраңыз немесе /build ашыңыз.",
};
