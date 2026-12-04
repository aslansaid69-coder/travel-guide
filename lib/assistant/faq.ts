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
      en: "Hi! I'm the Almaty, with love travel assistant. I can help you choose places, build a tour, check an approximate price, pick a guide or find events.",
      ru: "Привет! Я помощник сайта Almaty, with love. Помогу выбрать места, собрать тур, узнать примерную цену, подобрать гида или найти события.",
      kk: "Сәлем! Мен Almaty, with love сайтының көмекшісімін. Орын таңдауға, тур құрастыруға, бағаны білуге, гид табуға көмектесемін.",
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
      en: "Open /build: choose places, a date and the number of people, optionally a guide, then press Book. You pay a prepayment (online if available, or by Kaspi/bank transfer). The booking turns Paid, then the guide confirms the day plan.",
      ru: "Откройте /build: выберите места, дату и число людей, при желании гида, и нажмите «Забронировать». Затем внесите предоплату (онлайн, если доступно, или переводом Kaspi/на счёт). Бронь станет «Оплачено», потом гид подтвердит план дня.",
      kk: "/build бетін ашыңыз: орындарды, күнді және адам санын таңдаңыз, қаласаңыз гидті, сосын «Брондау» басыңыз. Алдын ала төлем жасаңыз (онлайн немесе Kaspi аударымымен). Бронь «Төленді» болады, сосын гид жоспарды растайды.",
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
      en: "After booking, your booking page shows the prepayment: pay online (PayPal or card, when enabled) or by Kaspi/bank transfer with your booking number as the reference. The booking turns Paid only after the payment is confirmed. Never send card numbers, CVV codes or passwords in the chat.",
      ru: "После бронирования на странице брони указана предоплата: оплатите онлайн (PayPal или картой, если включено) или переводом Kaspi/на счёт, указав номер брони. Бронь становится «Оплачено» только после подтверждения оплаты. Не отправляйте в чат данные карты, CVV или пароли.",
      kk: "Брондаудан кейін бронь бетінде алдын ала төлем көрсетіледі: онлайн (PayPal не карта) немесе бронь нөмірімен Kaspi аударымы арқылы төлеңіз. Төлем расталғанда ғана бронь «Төленді» болады. Чатқа карта деректерін, CVV не құпиясөз жібермеңіз.",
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
