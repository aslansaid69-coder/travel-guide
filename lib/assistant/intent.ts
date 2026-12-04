/**
 * Small-talk and topic detection (pure, unit-tested). Used before/without the AI so
 * greetings get a greeting back and unrelated questions get a polite redirect
 * (instead of a random catalog answer or an "I'll tell the admin" message).
 */
import type { Lang } from "./faq";

export type Intent = "greeting" | "thanks" | "bye" | "travel" | "offtopic";

const GREETING =
  /^(?:привет(?:ик|ствую)?|здравствуй(?:те)?|здрасьте|добр(?:ый|ое|ого)\s+(?:день|вечер|утро|утра|дня|вечера)|доброе\s+утро|хай|салам(?:\s+алейкум)?|сәлем(?:етсіз\s*бе)?|сәлеметсіз\s*бе|қайырлы\s+(?:таң|күн|кеш)|hi|hello|hey|hiya|good\s+(?:morning|afternoon|evening)|greetings|yo)(?![\p{L}])[\s!.,)(:;-]*(?:there|all|everyone|бот|bot|помощник)?[\s!.,)(:;-]*$/iu;
const THANKS = /^(?:спасибо|благодарю|спс|рахмет|рақмет|thanks?|thank\s+you|thx|ty)(?![\p{L}])[\s!.,)(:;-]*(?:большое|very much|a lot|көп)?[\s!.,)(:;-]*$/iu;
const BYE = /^(?:пока|до\s+свидания|всего\s+доброго|сау\s+бол(?:ыңыз)?|bye|goodbye|see\s+you)(?![\p{L}])[\s!.,)(:;-]*$/iu;

/** Words that make a message about travel in Almaty (en / ru / kk stems). */
const TRAVEL =
  /(tour|trip|travel|rent|rental|hire|snowboard|skat|horse|camp|tent|bike|child|souvenir|shop|visa|airport|sim card|money|exchange|прокат|аренд|сноуборд|коньк|лошад|кемп|палат|велосип|ребен|ребён|сувенир|виза|аэропорт|сим-карт|обмен|валют|place|visit|sight|see|go to|where|lake|canyon|mountain|hike|ski|museum|park|guide|price|cost|how much|ticket|book|reserv|pay|refund|cancel|event|concert|show|festival|weather|almaty|kazakhstan|hotel|transfer|transport|taxi|day|itinerar|route|map|food|eat|restaurant|bazaar|winter|summer|kids|family|тур|поезд|путеш|экскурс|мест|посмотр|посетит|куда|где|озер|каньон|гор|поход|лыж|музе|парк|гид|цен|стои|сколько|билет|брон|оплат|плат|возврат|отмен|событи|концерт|афиш|фестивал|погод|алмат|казахст|отел|гостиниц|трансфер|такси|маршрут|карт|еда|поест|ресторан|базар|зим|лет|дет|семь|день|дня|дней|саяхат|орын|көл|тау|гид|баға|қанша|билет|брондау|төлем|іс-шара|ауа райы|күн)/i;

export function detectIntent(text: string, placeMatched = false): Intent {
  const t = text.trim().replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").trim();
  if (GREETING.test(t)) return "greeting";
  if (THANKS.test(t)) return "thanks";
  if (BYE.test(t)) return "bye";
  if (placeMatched || TRAVEL.test(t)) return "travel";
  return "offtopic";
}

export const SMALLTALK: Record<Exclude<Intent, "travel">, Record<Lang, string>> = {
  greeting: {
    en: "Hi! 👋 I'm the Almaty, with love travel assistant. I can help you choose places, build a tour, check an approximate price, pick a guide or find events. What are you planning?",
    ru: "Привет! 👋 Я помощник сайта Almaty, with love. Помогу выбрать места, собрать тур, узнать примерную цену, подобрать гида или найти события. Что планируете?",
    kk: "Сәлем! 👋 Мен Almaty, with love сайтының көмекшісімін. Орын таңдауға, тур құрастыруға, шамамен бағаны білуге, гид табуға немесе іс-шараларды көруге көмектесемін. Не жоспарлап жүрсіз?",
  },
  thanks: {
    en: "You're welcome! Ask me anything else about your trip to Almaty. 😊",
    ru: "Пожалуйста! Если будут ещё вопросы о поездке по Алматы — пишите. 😊",
    kk: "Оқасы жоқ! Алматы сапары туралы тағы сұрақ болса, жазыңыз. 😊",
  },
  bye: {
    en: "Have a great trip! See you in Almaty. 🏔️",
    ru: "Хорошей поездки! До встречи в Алматы. 🏔️",
    kk: "Сапарыңыз сәтті болсын! Алматыда кездескенше. 🏔️",
  },
  offtopic: {
    en: "I can only help with trips in Almaty: places, tours, prices, guides, events and bookings. For example, ask: “What can I see in one day?” or “How much is a tour to Charyn Canyon?”",
    ru: "Я помогаю только с поездками по Алматы: места, туры, цены, гиды, события и бронирование. Например, спросите: «Что посмотреть за один день?» или «Сколько стоит тур на Чарын?»",
    kk: "Мен тек Алматыдағы сапарларға көмектесемін: орындар, турлар, бағалар, гидтер, іс-шаралар және брондау. Мысалы: «Бір күнде не көруге болады?»",
  },
};
