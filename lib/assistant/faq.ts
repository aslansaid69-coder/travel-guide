/**
 * Built-in answers used as AI context and as the fallback when the free AI is
 * missing or over its limit — so the chat never breaks. Pure (unit-tested).
 */
export type Lang = "en" | "ru" | "kk";
type Text = Record<Lang, string>;
export type FaqEntry = { id: string; keywords: string[]; answer: Text };

export const FAQ: FaqEntry[] = [
  {
    id: "book",
    keywords: ["book", "booking", "reserve", "how to", "забронир", "бронь", "заказать", "как", "брондау", "қалай", "тур"],
    answer: {
      en: "Open “Build a tour” (/build), pick places, travellers and a date, choose a guide and pay the prepayment by card. You will see the booking under “My trips”.",
      ru: "Откройте «Собрать тур» (/build): выберите места, количество людей и дату, гида и внесите предоплату картой. Бронь появится в разделе «Мои поездки».",
      kk: "«Тур құрастыру» (/build) бетін ашыңыз: орындарды, адам санын, күнді және гидті таңдап, картамен алдын ала төлеңіз. Бронь «Менің сапарларым» бөлімінде көрінеді.",
    },
  },
  {
    id: "price",
    keywords: ["price", "cost", "how much", "expensive", "цена", "стоим", "сколько", "дорого", "баға", "қанша", "құны"],
    answer: {
      en: "Tour prices are approximate: entrance tickets × people + distance × price per km + guide day rate × days + a service fee. The builder (/build) shows the exact breakdown instantly. The final amount may differ.",
      ru: "Цена тура ориентировочная: билеты × количество людей + расстояние × цена за км + ставка гида × дни + сервисный сбор. Точную разбивку сразу показывает конструктор (/build). Итог может отличаться.",
      kk: "Тур бағасы шамамен: билеттер × адам саны + қашықтық × км бағасы + гид ставкасы × күн + қызмет ақысы. Толық есепті /build беті бірден көрсетеді. Соңғы сома өзгеруі мүмкін.",
    },
  },
  {
    id: "payment",
    keywords: ["pay", "payment", "card", "refund", "оплат", "карт", "возврат", "деньги", "төле", "карта", "қайтару"],
    answer: {
      en: "We accept bank cards through Stripe’s secure checkout; we never see your card number. Cancellations and refunds follow the terms shown before payment — write to our team if plans change.",
      ru: "Оплата банковской картой через защищённую страницу Stripe; номер карты мы не видим. Отмена и возврат — по условиям, показанным перед оплатой. Если планы изменились, напишите нам.",
      kk: "Төлем Stripe қауіпсіз беті арқылы банк картасымен қабылданады; карта нөмірін біз көрмейміз. Бас тарту мен қайтару төлем алдында көрсетілген шарттар бойынша.",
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
    keywords: ["weather", "season", "when", "winter", "summer", "погода", "сезон", "когда", "зима", "лето", "ауа", "қашан", "қыс", "жаз"],
    answer: {
      en: "Mountain lakes and canyons are best from May to October; Shymbulak is for skiing from December to March. Mountain weather changes fast — bring layers.",
      ru: "Горные озёра и каньоны лучше всего с мая по октябрь; Шымбулак — лыжи с декабря по март. В горах погода меняется быстро — возьмите тёплую одежду.",
      kk: "Тау көлдері мен шатқалдарға мамыр–қазан айлары қолайлы; Шымбұлақ — желтоқсан–наурыз шаңғы. Тауда ауа райы тез өзгереді.",
    },
  },
  {
    id: "contact",
    keywords: ["contact", "phone", "whatsapp", "email", "help", "контакт", "телефон", "почта", "помощь", "байланыс", "көмек"],
    answer: {
      en: "Our team answers by email and WhatsApp (see the footer). In an emergency call 112.",
      ru: "Наша команда отвечает по почте и в WhatsApp (контакты внизу страницы). В экстренной ситуации звоните 112.",
      kk: "Біздің команда пошта және WhatsApp арқылы жауап береді (беттің төменгі жағында). Төтенше жағдайда 112.",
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
    const s = f.keywords.reduce((a, k) => a + (t.includes(k) ? k.length : 0), 0);
    if (s > score) [best, score] = [f, s];
  }
  return best;
}

export const wantsPrice = (text: string) => /price|cost|how much|budget|цен|стоим|сколько|бюджет|баға|қанша|құны/i.test(text);

export type Searchable = { id: string; name: string; nameRu: string; nameKk: string; category: string; description: string };
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);

/** Places whose names (all languages), category or description match the message. */
export function rankPlaces<T extends Searchable>(text: string, places: T[], limit = 5): T[] {
  const q = words(text);
  if (!q.length) return [];
  const scored = places.map((p) => {
    const names = words(`${p.name} ${p.nameRu} ${p.nameKk}`);
    const rest = words(`${p.category} ${p.description}`);
    let s = 0;
    for (const w of q) {
      const stem = w.slice(0, Math.max(4, w.length - 2));
      if (names.some((n) => n.startsWith(stem))) s += 5;
      else if (rest.some((n) => n.startsWith(stem))) s += 1;
    }
    return { p, s };
  });
  return scored.filter((x) => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.p);
}

export const NO_ANSWER: Text = {
  en: "I can help with places in Almaty, approximate tour prices, guides and booking. Try “Big Almaty Lake price” or open /build to plan a tour.",
  ru: "Я помогу с местами Алматы, примерной ценой тура, гидами и бронированием. Спросите, например, «сколько стоит Большое Алматинское озеро», или откройте /build.",
  kk: "Алматы орындары, тур бағасы, гидтер және брондау бойынша көмектесемін. Мысалы, «Үлкен Алматы көлі бағасы» деп сұраңыз немесе /build ашыңыз.",
};
