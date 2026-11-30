/** Shared public guide facts used by the page and the no-key bot. */
export const travelTips = [
  {
    title: "Before you fly",
    text: "Entry rules depend on your passport and itinerary. Check visa, QazETA, passport-validity, and host-registration requirements before booking. Ask your accommodation to confirm any arrival notification.",
    url: "https://qazeta.kz/en/",
    source: "Check official entry guidance",
  },
  {
    title: "Money, made simple",
    text: "The local currency is the Kazakhstani tenge (KZT, ₸). Cards are common in the city; carry some cash for markets and small vendors. Use bank ATMs or authorised exchange desks and check fees with your bank.",
    url: "https://nta.visitalmaty.kz/en/guides/almaty-practical-tips",
    source: "Visitor essentials",
  },
  {
    title: "Getting around",
    text: "Yandex Go is useful for app-booked rides. The metro is a straightforward way to cross the centre; buses reach further into the city. Check current routes and payment options with ONAY or a local map app. Bus 12 serves the Medeu direction.",
    url: "https://nta.visitalmaty.kz/en/transit",
    source: "Explore local transport",
  },
  {
    title: "Stay connected",
    text: "Bring your passport to an official mobile operator shop to buy a local SIM. Ask staff about device and SIM registration. An eSIM may work if your phone supports it; check coverage, roaming, and registration rules before paying.",
    url: "https://beeline.kz/ru/ctn-registration?isFrame=false&region=akm",
    source: "Operator registration guidance",
  },
  {
    title: "Travel with confidence",
    text: "Keep valuables secure in crowded places and use official or app-booked taxis. Mountain weather changes quickly: carry layers, water, and a charged phone, and tell someone your route. Check current trail and road conditions before heading out.",
    url: "https://www.gov.uk/foreign-travel-advice/kazakhstan/safety-and-security",
    source: "Read current safety advice",
  },
  {
    title: "A city for every season",
    text: "Spring brings blossom and changeable weather. Summer days can be hot, with cooler air higher up. Autumn is crisp and colourful. Winter means cold streets and mountain snow. Pack layers year-round and check the forecast for your exact destination.",
    url: "https://nta.visitalmaty.kz/en/guides/almaty-practical-tips",
    source: "Plan for the seasons",
  },
  {
    title: "Come hungry",
    text: "Try beshbarmak (meat and noodles), baursak (golden fried dough), manty (steamed dumplings), and lagman (noodles). Share a pot of tea. Meat and dairy are common, so explain allergies or dietary preferences clearly before ordering.",
    url: "https://visitalmaty.kz/",
    source: "Discover more of Almaty",
  },
];

const tipTerms = [
  /\b(?:visa|passport|entry rules|immigration)\b|виза|паспорт|кіру/i,
  /\b(?:currency|tenge|exchange|money)\b|валют|тенге|ақша/i,
  /\b(?:transport|bus|buses|metro|taxi|yandex)\b|автобус|метро|такси|көлік/i,
  /\b(?:sim|esim|mobile|internet)\b|сим.карт|связь|байланыс/i,
  /\b(?:safety|safe|emergency)\b|безопас|қауіпсіз/i,
  /\b(?:season|seasons|best time to visit)\b|сезон|когда ехать|мезгіл/i,
  /\b(?:food|eat|eating|beshbarmak|vegetarian)\b|еда|поесть|бешбармак|тағам/i,
];
export function matchingTravelTips(message: string) {
  return travelTips.filter((_, i) => tipTerms[i].test(message));
}
