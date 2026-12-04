"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { pick, useLanguage, type Lang } from "@/components/hub/language";
import { bookTour, getQuote, type QuoteResult } from "@/app/build/actions";
import {
  restoreTourDraft,
  plannerHandoff,
  type TourDraft,
} from "@/lib/client/tour-draft";
import { RouteMap } from "./route-map";

export type BuilderPlace = {
  id: string;
  slug: string;
  name: string;
  nameRu: string;
  nameKk: string;
  category: string;
  region: string;
  image: string;
  duration: number;
  lat: number;
  lng: number;
  priceLabel: string;
};
type Draft = TourDraft;
type Step = 1 | 2 | 3 | 4 | 5 | 6;
type Tri = [string, string, string];
const STEPS: Step[] = [1, 2, 3, 4, 5, 6];
const DRAFT_KEY = "almaty-tour-draft";
const STEP_KEY = "almaty-tour-step";
const money = (minor: number, currency = "KZT") =>
  new Intl.NumberFormat("ru-KZ", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(minor / 100);
const tomorrow = () =>
  new Date(Date.now() + 5 * 3600000 + 86400000).toISOString().slice(0, 10);
const duration = (min: number) =>
  min >= 120 ? `${Math.round(min / 60)} h` : `${min} min`;

const t = (lang: Lang, en: string, ru: string, kk: string) =>
  pick(lang, { en, ru, kk });

const STEP_LABELS: Record<Step, Tri> = {
  1: ["Places", "Места", "Орындар"],
  2: ["Map & route", "Карта и маршрут", "Карта және бағыт"],
  3: ["Dates & people", "Даты и люди", "Күндер және адамдар"],
  4: ["Guide", "Гид", "Гид"],
  5: ["Review", "Проверка", "Тексеру"],
  6: ["Pay", "Оплата", "Төлем"],
};
const STEP_TITLES: Record<Step, Tri> = {
  1: ["Choose your places", "Выберите места", "Орындарды таңдаңыз"],
  2: ["Your route on the map", "Ваш маршрут на карте", "Картадағы бағытыңыз"],
  3: ["When and who is going?", "Когда и кто едет?", "Қашан және кім барады?"],
  4: ["Choose a guide", "Выберите гида", "Гидті таңдаңыз"],
  5: ["Check your tour", "Проверьте тур", "Турды тексеріңіз"],
  6: ["Book and pay", "Бронирование и оплата", "Брондау және төлем"],
};

const CATEGORY_LABELS: Record<string, Tri> = {
  nature: ["Nature", "Природа", "Табиғат"],
  mountains: ["Mountains", "Горы", "Таулар"],
  mountain: ["Mountains", "Горы", "Таулар"],
  lake: ["Lakes", "Озёра", "Көлдер"],
  museum: ["Museums", "Музеи", "Мұражайлар"],
  park: ["Parks", "Парки", "Саябақтар"],
  culture: ["Culture", "Культура", "Мәдениет"],
  landmark: ["Landmarks", "Достопримечательности", "Көрікті жерлер"],
  attraction: ["Attractions", "Достопримечательности", "Көрікті жерлер"],
  ski: ["Ski", "Лыжи", "Шаңғы"],
  canyon: ["Canyons", "Каньоны", "Шатқалдар"],
  viewpoint: ["Viewpoints", "Смотровые", "Көрініс алаңдары"],
  activity: ["Activities", "Активности", "Белсенділік"],
  market: ["Markets", "Рынки", "Базарлар"],
  beach: ["Beaches", "Пляжи", "Жағажайлар"],
};

/** Plain-language explanation of each price line (shown on the review step). */
const LINE_HELP: Record<string, Tri> = {
  tickets: [
    "Entrance fees the places publish, for everyone in your group.",
    "Входные билеты, которые публикуют сами места, на всю группу.",
    "Орындар жариялаған кіру бағасы, бүкіл топқа.",
  ],
  transport: [
    "A car with a driver for every tour day, fuel included.",
    "Машина с водителем на каждый день тура, с топливом.",
    "Әр тур күніне жүргізушісі бар көлік, жанармаймен.",
  ],
  guide: [
    "The guide's own day rate for the number of days.",
    "Ставка гида за день, умноженная на количество дней.",
    "Гидтің күндік ақысы, күндер санына көбейтілген.",
  ],
  commission: [
    "Our fee for planning, support and secure payment.",
    "Наша комиссия за планирование, поддержку и безопасную оплату.",
    "Жоспарлау, қолдау және қауіпсіз төлем үшін біздің ақы.",
  ],
};
const LINE_NAMES: Record<string, Tri> = {
  tickets: ["Entrance tickets", "Входные билеты", "Кіру билеттері"],
  transport: ["Transport", "Транспорт", "Көлік"],
  guide: ["Guide", "Гид", "Гид"],
  commission: ["Service fee", "Комиссия сервиса", "Қызмет ақысы"],
};

export function TourBuilder({
  places,
  maxPlaces,
  start,
  depositPercent,
  cardPayments = false,
}: {
  places: BuilderPlace[];
  maxPlaces: number;
  start: { lat: number; lng: number; label: string };
  depositPercent: number;
  /** Card checkout connected? Otherwise prepayment is by Kaspi/bank transfer (free). */
  cardPayments?: boolean;
}) {
  const { lang } = useLanguage();
  const tr = (v: Tri) => t(lang, v[0], v[1], v[2]);
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>({
    ids: [],
    adults: 2,
    children: 0,
    startDate: "",
    guideId: "",
  });
  const [step, setStep] = useState<Step>(1);
  const [stepError, setStepError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [response, setResponse] = useState<{
    key: string;
    result: QuoteResult;
  } | null>(null);
  const [contact, setContact] = useState({
    name: "",
    phone: "",
    notes: "",
    accept: false,
  });
  const [bookingError, setBookingError] = useState("");
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState("");
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Restore a saved draft (and ?add=<id> from place pages) after hydration.
  useEffect(() => {
    if (!places.length) return; // A transient catalog outage must not erase the saved route.
    let saved: unknown = null;
    let savedStep = 1;
    try {
      saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      savedStep = Number(sessionStorage.getItem(STEP_KEY) || 1);
    } catch {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* Storage can be disabled. */
      }
    }
    const add = new URLSearchParams(location.search).get("add");
    const base = restoreTourDraft(
      saved,
      places.map((p) => p.id),
      maxPlaces,
      tomorrow(),
    );
    const known = new Set(places.map((p) => p.id));
    base.ids = base.ids.filter((id) => known.has(id));
    if (
      add &&
      known.has(add) &&
      !base.ids.includes(add) &&
      base.ids.length < maxPlaces
    )
      base.ids = [...base.ids, add];
    // Never resume past a step whose requirements are no longer met.
    const resume = Math.min(
      add ? 1 : savedStep,
      !base.ids.length ? 1 : !base.startDate ? 3 : 6,
    );
    /* eslint-disable react-hooks/set-state-in-effect -- the draft lives in browser storage, readable only after hydration */
    setDraft(base);
    setStep((STEPS.includes(resume as Step) ? resume : 1) as Step);
    setHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [places, maxPlaces]);
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      sessionStorage.setItem(STEP_KEY, String(step));
    } catch {
      /* The in-memory plan remains usable. */
    }
  }, [draft, step, hydrated]);
  // The browser Back button moves to the previous wizard step.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const s = Number((e.state as { tourStep?: number } | null)?.tourStep);
      if (STEPS.includes(s as Step)) {
        setStepError("");
        setStep(s as Step);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // Remember which step the first history entry belongs to.
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (!history.state?.tourStep)
        history.replaceState({ ...history.state, tourStep: step }, "");
    } catch {
      /* History can be unavailable in embedded views. */
    }
  }, [hydrated, step]);

  const quoteKey = JSON.stringify([draft, lang]);
  const result = response?.key === quoteKey ? response.result : null;
  // Re-quote on the server whenever the selection changes (debounced).
  useEffect(() => {
    if (!hydrated || !draft.ids.length) return;
    let current = true;
    const timer = setTimeout(() => {
      startTransition(async () => {
        try {
          const next = await getQuote({
            placeIds: draft.ids,
            adults: draft.adults,
            children: draft.children,
            language: lang,
            ...(draft.startDate ? { startDate: draft.startDate } : {}),
            ...(draft.guideId ? { guideId: draft.guideId } : {}),
          });
          if (current) setResponse({ key: quoteKey, result: next });
        } catch {
          if (current)
            setResponse({
              key: quoteKey,
              result: {
                ok: false,
                error: t(
                  lang,
                  "The estimate could not load. Check your connection and change a selection to retry.",
                  "Не удалось загрузить оценку. Проверьте интернет и измените выбор, чтобы повторить.",
                  "Бағаны жүктеу мүмкін болмады. Интернетті тексеріп, қайталаңыз.",
                ),
              },
            });
        }
      });
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [draft, lang, hydrated, quoteKey]);

  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const categories = useMemo(
    () => [...new Set(places.map((p) => p.category))].sort(),
    [places],
  );
  const selected = draft.ids
    .map((id) => byId.get(id))
    .filter((p): p is BuilderPlace => !!p);
  const name = (p: BuilderPlace) =>
    pick(lang, { en: p.name, ru: p.nameRu, kk: p.nameKk });
  const toggle = (id: string) => {
    setStepError("");
    setDraft((d) => ({
      ...d,
      guideId: "",
      ids: d.ids.includes(id)
        ? d.ids.filter((x) => x !== id)
        : d.ids.length >= maxPlaces
          ? d.ids
          : [...d.ids, id],
    }));
  };
  const move = (id: string, dir: -1 | 1) =>
    setDraft((d) => {
      const i = d.ids.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.ids.length) return d;
      const ids = [...d.ids];
      [ids[i], ids[j]] = [ids[j], ids[i]];
      return { ...d, ids };
    });
  const needle = filter.trim().toLowerCase();
  const visible = places.filter(
    (p) =>
      (!category || p.category === category) &&
      (!needle ||
        `${p.name} ${p.nameRu} ${p.nameKk} ${p.category} ${p.region}`
          .toLowerCase()
          .includes(needle)),
  );
  const q = result?.ok ? result.quote : null;
  const guides = result?.ok ? result.guides : null;
  const people = draft.adults + draft.children;

  /** Returns an error message when steps up to `s` are not complete. */
  const validate = (s: Step): string => {
    if (!selected.length)
      return t(
        lang,
        "Choose at least one place to continue.",
        "Выберите хотя бы одно место, чтобы продолжить.",
        "Жалғастыру үшін кемінде бір орынды таңдаңыз.",
      );
    if (s >= 3) {
      if (!draft.startDate)
        return t(
          lang,
          "Pick the day your tour starts.",
          "Выберите день начала тура.",
          "Тур басталатын күнді таңдаңыз.",
        );
      if (draft.startDate < tomorrow())
        return t(
          lang,
          "The start date must be tomorrow or later.",
          "Дата начала — не раньше завтрашнего дня.",
          "Басталу күні ертеңнен кейін болуы керек.",
        );
      if (people > 40)
        return t(
          lang,
          "A group can have up to 40 people.",
          "В группе может быть не больше 40 человек.",
          "Топта 40 адамнан артық болмауы керек.",
        );
    }
    if (s >= 2 && result && !result.ok) return result.error;
    if (s >= 4 && !q)
      return t(
        lang,
        "Wait a moment — the price is still being calculated.",
        "Подождите — цена ещё рассчитывается.",
        "Күте тұрыңыз — баға есептелуде.",
      );
    return "";
  };
  const go = (next: Step) => {
    if (next > step) {
      const error = validate((next - 1) as Step);
      if (error) {
        setStepError(error);
        return;
      }
    }
    setStepError("");
    setStep(next);
    try {
      history.pushState({ ...history.state, tourStep: next }, "");
    } catch {
      /* History can be unavailable in embedded views. */
    }
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const priceRange = q
    ? q.estimate.total.min === q.estimate.total.max
      ? money(q.estimate.total.min, q.estimate.currency)
      : `${money(q.estimate.total.min, q.estimate.currency)} – ${money(q.estimate.total.max, q.estimate.currency)}`
    : null;
  const nextLabel =
    step === 5
      ? t(lang, "Continue to payment", "Перейти к оплате", "Төлемге өту")
      : step === 4 && !draft.guideId
        ? t(lang, "Skip — team picks a guide", "Пропустить — гида выберет команда", "Өткізу — гидті команда таңдайды")
        : t(lang, "Next", "Далее", "Келесі");
  const days = (n: number) =>
    `${n} ${t(lang, n > 1 ? "days" : "day", "дн.", "күн")}`;
  const peopleText = `${draft.adults} ${t(lang, "adults", "взр.", "ересек")}${
    draft.children > 0 ? `, ${draft.children} ${t(lang, "children", "дет.", "бала")}` : ""
  }`;
  const guideText =
    draft.guideId && q?.guide
      ? q.guide.name
      : t(lang, "our team assigns a free guide", "команда назначит свободного гида", "команда бос гидті тағайындайды");

  const summary = (
    <section className="tour-card tour-summary" aria-live="polite" aria-busy={pending}>
      <h2>{t(lang, "Your tour", "Ваш тур", "Сіздің туыңыз")}</h2>
      <dl>
        <div>
          <dt>{t(lang, "Places", "Места", "Орындар")}</dt>
          <dd>
            {selected.length
              ? selected.map(name).join(" → ")
              : t(lang, "not chosen yet", "ещё не выбраны", "әлі таңдалмаған")}
          </dd>
        </div>
        <div>
          <dt>{t(lang, "Dates", "Даты", "Күндер")}</dt>
          <dd>
            {draft.startDate
              ? q?.endDate && q.endDate !== draft.startDate
                ? `${draft.startDate} → ${q.endDate}`
                : draft.startDate
              : "—"}
          </dd>
        </div>
        <div>
          <dt>{t(lang, "People", "Люди", "Адамдар")}</dt>
          <dd>{peopleText}</dd>
        </div>
        <div>
          <dt>{t(lang, "Guide", "Гид", "Гид")}</dt>
          <dd>{guideText}</dd>
        </div>
      </dl>
      <p className="tour-summary-price">
        <span>{t(lang, "Approximate price", "Примерная цена", "Шамамен баға")}</span>
        <strong>
          {!selected.length
            ? "—"
            : (priceRange ?? t(lang, "calculating…", "считаем…", "есептелуде…"))}
        </strong>
      </p>
      {!selected.length && (
        <p className="platform-muted tour-summary-note">
          {t(lang, "Add places to see the price.", "Добавьте места, чтобы увидеть цену.", "Бағаны көру үшін орын қосыңыз.")}
        </p>
      )}
      {q && (
        <p className="platform-muted tour-summary-note">
          {t(lang, "Prepayment", "Предоплата", "Алдын ала төлем")}:{" "}
          {money(q.estimate.depositMinor, q.estimate.currency)} ({depositPercent}%)
        </p>
      )}
    </section>
  );

  const counter = (n: number, setter: (v: number) => void, min: number, label: string) => (
    <div className="tour-counter">
      <span>{label}</span>
      <div>
        <button type="button" aria-label={`${label}: −1`} disabled={n <= min} onClick={() => setter(n - 1)}>
          −
        </button>
        <output aria-live="polite">{n}</output>
        <button type="button" aria-label={`${label}: +1`} disabled={people >= 40} onClick={() => setter(n + 1)}>
          +
        </button>
      </div>
    </div>
  );

  return (
    <>
      <p className="eyebrow">
        {t(lang, "TOUR BUILDER", "КОНСТРУКТОР ТУРА", "ТУР ҚҰРАСТЫРУШЫ")}
      </p>
      <h1>
        {t(lang, "Your Almaty, your way.", "Ваш Алматы — по-вашему.", "Сіздің Алматыңыз — өз қалауыңызша.")}
      </h1>
      <nav aria-label={t(lang, "Booking steps", "Шаги бронирования", "Брондау қадамдары")}>
        <div
          className="tour-progress"
          role="progressbar"
          aria-label={t(lang, "Booking progress", "Прогресс бронирования", "Брондау барысы")}
          aria-valuemin={1}
          aria-valuemax={6}
          aria-valuenow={step}
          aria-valuetext={`${t(lang, "Step", "Шаг", "Қадам")} ${step} / 6: ${tr(STEP_LABELS[step])}`}
        >
          <span style={{ width: `${(step / 6) * 100}%` }} />
        </div>
        <ol className="tour-steps">
          {STEPS.map((s) => (
            <li key={s} aria-current={step === s ? "step" : undefined} data-done={s < step || undefined}>
              {s < step ? (
                <button type="button" onClick={() => go(s)}>
                  <span className="tour-step-num" aria-hidden>✓</span> <span className="tour-step-label">{tr(STEP_LABELS[s])}</span>
                </button>
              ) : (
                <span>
                  <span className="tour-step-num">{s}</span> <span className="tour-step-label">{tr(STEP_LABELS[s])}</span>
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="tour-grid">
        <section className="tour-card tour-stepcard" aria-labelledby="tour-step-title">
          <h2 id="tour-step-title" ref={headingRef} tabIndex={-1}>
            <small>
              {t(lang, "Step", "Шаг", "Қадам")} {step} / 6
            </small>
            {tr(STEP_TITLES[step])}
          </h2>

          {step === 1 && (
            <>
              <p className="tour-hint">
                {t(
                  lang,
                  `Tap “Add” on the places you want to visit (up to ${maxPlaces}). You can change the order on the next step.`,
                  `Нажмите «Добавить» у мест, которые хотите посетить (до ${maxPlaces}). Порядок можно поменять на следующем шаге.`,
                  `Барғыңыз келетін орындарда «Қосу» басыңыз (${maxPlaces} дейін). Ретін келесі қадамда өзгертуге болады.`,
                )}
              </p>
              <div className="tour-filters">
                <input
                  type="search"
                  placeholder={t(lang, "Search places…", "Найти место…", "Орынды іздеу…")}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  aria-label={t(lang, "Search places", "Поиск мест", "Орындарды іздеу")}
                />
                <p className="tour-count" role="status">
                  {t(lang, "Selected", "Выбрано", "Таңдалды")} <strong>{selected.length}</strong>{" "}
                  {t(lang, "of", "из", "/")} {maxPlaces}
                </p>
              </div>
              {categories.length > 1 && (
                <div className="tour-chips" role="group" aria-label={t(lang, "Category", "Категория", "Санат")}>
                  <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>
                    {t(lang, "All", "Все", "Барлығы")}
                  </button>
                  {categories.map((c) => (
                    <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(category === c ? "" : c)}>
                      {CATEGORY_LABELS[c] ? tr(CATEGORY_LABELS[c]) : c}
                    </button>
                  ))}
                </div>
              )}
              {!places.length && (
                <div className="tour-empty" role="status">
                  <p>
                    {t(
                      lang,
                      "The place catalog is temporarily unavailable. Reload this page to try again.",
                      "Каталог временно недоступен. Обновите страницу.",
                      "Каталог уақытша қолжетімсіз. Бетті жаңартыңыз.",
                    )}
                  </p>
                  <button type="button" className="button button-outline" onClick={() => router.refresh()}>
                    {t(lang, "Reload catalog", "Обновить каталог", "Каталогты жаңарту")}
                  </button>
                </div>
              )}
              {!visible.length && places.length > 0 && (
                <div className="tour-empty" role="status">
                  <p>
                    {t(lang, "No places match your search.", "По вашему запросу ничего не найдено.", "Іздеуіңіз бойынша ештеңе табылмады.")}
                  </p>
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => {
                      setFilter("");
                      setCategory("");
                    }}
                  >
                    {t(lang, "Clear filters", "Сбросить фильтры", "Сүзгілерді тазалау")}
                  </button>
                </div>
              )}
              <ul className="tour-places">
                {visible.map((p) => {
                  const order = draft.ids.indexOf(p.id);
                  const chosen = order >= 0;
                  const full = !chosen && draft.ids.length >= maxPlaces;
                  return (
                    <li key={p.id} className="tour-place" data-selected={chosen || undefined}>
                      {chosen && <span className="tour-order" aria-hidden>{order + 1}</span>}
                      {p.image ? (
                        <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="tour-place-noimg" aria-hidden>
                          {name(p).slice(0, 1)}
                        </span>
                      )}
                      <div className="tour-place-body">
                        <strong>{name(p)}</strong>
                        <small>
                          {p.priceLabel === "free"
                            ? t(lang, "Free entry", "Вход свободный", "Кіру тегін")
                            : p.priceLabel || t(lang, "Price not found", "Цена не найдена", "Баға табылмады")}
                          {" · ≈ "}
                          {duration(p.duration)}
                        </small>
                        <span className="tour-place-actions">
                          <Link href={`/places/${p.slug}`} target="_blank">
                            {t(lang, "Details", "Подробнее", "Толығырақ")}
                          </Link>
                          <button
                            type="button"
                            className={chosen ? "button button-outline" : "button button-accent"}
                            aria-pressed={chosen}
                            disabled={full}
                            title={
                              full
                                ? t(
                                    lang,
                                    `You can pick up to ${maxPlaces} places`,
                                    `Можно выбрать до ${maxPlaces} мест`,
                                    `${maxPlaces} орынға дейін таңдауға болады`,
                                  )
                                : undefined
                            }
                            onClick={() => toggle(p.id)}
                            aria-label={`${chosen ? t(lang, "Remove", "Убрать", "Алып тастау") : t(lang, "Add", "Добавить", "Қосу")}: ${name(p)}`}
                          >
                            {chosen ? t(lang, "Added", "Добавлено", "Қосылды") : t(lang, "+ Add", "+ Добавить", "+ Қосу")}
                          </button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {step === 2 && (
            <>
              <p className="tour-hint">
                {t(
                  lang,
                  `The tour starts at ${start.label}. Use the arrows to change the order of visits.`,
                  `Тур начинается: ${start.label}. Стрелками можно поменять порядок посещения.`,
                  `Тур басталатын орын: ${start.label}. Көрсеткілермен ретін өзгертуге болады.`,
                )}
              </p>
              <RouteMap
                points={selected.map((p) => ({ id: p.id, name: name(p), lat: p.lat, lng: p.lng }))}
                start={start}
                geometry={q && q.places.map((p) => p.id).join() === draft.ids.join() ? q.route.geometry : undefined}
              />
              <ol className="tour-route">
                {selected.map((p, i) => (
                  <li key={p.id}>
                    <span className="tour-order" aria-hidden>{i + 1}</span>
                    <Link href={`/places/${p.slug}`} target="_blank">
                      {name(p)}
                    </Link>
                    <span className="tour-route-actions">
                      <button type="button" aria-label={`${t(lang, "Move up", "Выше", "Жоғары")}: ${name(p)}`} disabled={i === 0} onClick={() => move(p.id, -1)}>
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`${t(lang, "Move down", "Ниже", "Төмен")}: ${name(p)}`}
                        disabled={i === selected.length - 1}
                        onClick={() => move(p.id, 1)}
                      >
                        ↓
                      </button>
                      <button type="button" aria-label={`${t(lang, "Remove", "Убрать", "Алып тастау")}: ${name(p)}`} onClick={() => toggle(p.id)}>
                        ✕
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
              {!selected.length && (
                <div className="tour-empty">
                  <p>{t(lang, "Your route is empty.", "Маршрут пуст.", "Бағыт бос.")}</p>
                </div>
              )}
              {q ? (
                <p className="platform-muted">
                  {t(lang, "Total distance", "Общее расстояние", "Жалпы қашықтық")}: ≈ {Math.round(q.estimate.distanceKm)} km ·{" "}
                  {t(lang, "driving", "в пути", "жолда")} ≈ {Math.floor(q.estimate.driveMinutes / 60)} h {q.estimate.driveMinutes % 60} min ·{" "}
                  {days(q.estimate.days)}
                  <small style={{ display: "block" }}>{q.route.note}</small>
                </p>
              ) : (
                selected.length > 0 && (
                  <p className="platform-muted" role="status">
                    {t(lang, "Calculating the route…", "Считаем маршрут…", "Бағыт есептелуде…")}
                  </p>
                )
              )}
              <button type="button" className="button button-outline" onClick={() => go(1)}>
                {t(lang, "+ Add or change places", "+ Добавить или изменить места", "+ Орындарды қосу не өзгерту")}
              </button>
            </>
          )}

          {step === 3 && (
            <div className="tour-form">
              <label>
                {t(lang, "Start date", "Дата начала", "Басталу күні")}
                <input
                  type="date"
                  min={tomorrow()}
                  value={draft.startDate}
                  aria-invalid={!!stepError && !draft.startDate}
                  onChange={(e) => {
                    setStepError("");
                    setDraft((d) => ({ ...d, startDate: e.target.value, guideId: "" }));
                  }}
                />
              </label>
              {draft.startDate && q?.endDate && q.endDate !== draft.startDate && (
                <p className="platform-muted">
                  {t(
                    lang,
                    `Your route takes ${q.estimate.days} days: ${draft.startDate} → ${q.endDate}.`,
                    `Маршрут занимает ${q.estimate.days} дн.: ${draft.startDate} → ${q.endDate}.`,
                    `Бағыт ${q.estimate.days} күн алады: ${draft.startDate} → ${q.endDate}.`,
                  )}
                </p>
              )}
              {counter(draft.adults, (v) => setDraft((d) => ({ ...d, adults: Math.max(1, Math.min(40, v)) })), 1, t(lang, "Adults", "Взрослые", "Ересектер"))}
              {counter(
                draft.children,
                (v) => setDraft((d) => ({ ...d, children: Math.max(0, Math.min(40, v)) })),
                0,
                t(lang, "Children", "Дети", "Балалар"),
              )}
              <p className="tour-hint">
                {t(
                  lang,
                  "Up to 40 people per group. The price in the summary updates as you change these.",
                  "До 40 человек в группе. Цена в сводке обновляется сразу.",
                  "Топта 40 адамға дейін. Баға бірден жаңарады.",
                )}
              </p>
            </div>
          )}

          {step === 4 && (
            <>
              <p className="tour-hint">
                {t(
                  lang,
                  "These guides are free on your dates. Choosing one is optional — if you skip, our team assigns a free guide.",
                  "Эти гиды свободны в ваши даты. Выбирать необязательно — если пропустите, команда назначит свободного гида.",
                  "Бұл гидтер сіздің күндеріңізде бос. Таңдау міндетті емес — өткізіп жіберсеңіз, команда бос гидті тағайындайды.",
                )}
              </p>
              {!guides && (
                <div className="tour-guides" aria-busy="true">
                  <div className="skeleton" style={{ height: 96 }} />
                  <div className="skeleton" style={{ height: 96 }} />
                </div>
              )}
              {guides && (
                <div className="tour-guides">
                  {!guides.length && (
                    <div className="tour-empty">
                      <p>
                        {t(
                          lang,
                          "No guide has published free days for these dates yet. You can still continue: our team will assign a guide who is free.",
                          "На эти даты гиды ещё не опубликовали свободные дни. Можно продолжить — команда назначит свободного гида.",
                          "Бұл күндерге гидтер бос күндерін әлі жарияламаған. Жалғастыра беріңіз — команда бос гидті тағайындайды.",
                        )}
                      </p>
                    </div>
                  )}
                  {guides.map((g) => (
                    <article key={g.id} className="tour-guide" aria-current={draft.guideId === g.id || undefined}>
                      {g.photo ? (
                        <img src={g.photo} alt="" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="avatar">{g.name.slice(0, 1)}</span>
                      )}
                      <div>
                        <strong>{g.name}</strong>
                        <p className="platform-muted">
                          {g.languages.join(" · ").toUpperCase()} · {g.experienceYears} {t(lang, "yrs experience", "лет опыта", "жыл тәжірибе")}
                          {g.rating !== null && ` · ★ ${g.rating.toFixed(1)}`}
                          {g.reviewCount > 0 && ` (${g.reviewCount})`}
                        </p>
                        <p>{g.bio.slice(0, 220)}</p>
                        <Link href={`/guides/${g.id}`} target="_blank">
                          {t(lang, "Profile & reviews", "Профиль и отзывы", "Профиль және пікірлер")} ↗
                        </Link>
                      </div>
                      <div>
                        <strong>{money(g.dayRateMinor, g.currency)}</strong>
                        <small className="platform-muted"> / {t(lang, "day", "день", "күн")}</small>
                        <br />
                        <button
                          type="button"
                          className={draft.guideId === g.id ? "button button-outline" : "button button-accent"}
                          aria-pressed={draft.guideId === g.id}
                          onClick={() => setDraft((d) => ({ ...d, guideId: d.guideId === g.id ? "" : g.id }))}
                        >
                          {draft.guideId === g.id ? t(lang, "Selected", "Выбран", "Таңдалды") : t(lang, "Choose", "Выбрать", "Таңдау")}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 5 && (
            <>
              <p className="tour-hint">
                {t(
                  lang,
                  "Here is what you pay for. Nothing is charged yet.",
                  "Вот из чего складывается цена. Пока ничего не списывается.",
                  "Баға неден тұрады. Әзірге ештеңе алынбайды.",
                )}
              </p>
              {!q && <div className="skeleton" style={{ height: 180 }} aria-busy="true" />}
              {q && (
                <>
                  <ul className="tour-review-facts">
                    <li>
                      <span>{t(lang, "Places", "Места", "Орындар")}</span>
                      {selected.map(name).join(" → ")}
                    </li>
                    <li>
                      <span>{t(lang, "Dates", "Даты", "Күндер")}</span>
                      {draft.startDate}
                      {q.endDate && q.endDate !== draft.startDate && ` → ${q.endDate}`} · {days(q.estimate.days)}
                    </li>
                    <li>
                      <span>{t(lang, "People", "Люди", "Адамдар")}</span>
                      {peopleText}
                    </li>
                    <li>
                      <span>{t(lang, "Guide", "Гид", "Гид")}</span>
                      {guideText}
                    </li>
                  </ul>
                  <table className="tour-breakdown">
                    <tbody>
                      {q.estimate.lines.map((l) => (
                        <tr key={l.key}>
                          <td>
                            {LINE_NAMES[l.key] ? tr(LINE_NAMES[l.key]) : l.key}
                            {LINE_HELP[l.key] && <small>{tr(LINE_HELP[l.key])}</small>}
                            <small>{l.detail}</small>
                          </td>
                          <td>
                            {l.min === l.max
                              ? money(l.min, q.estimate.currency)
                              : `${money(l.min, q.estimate.currency)} – ${money(l.max, q.estimate.currency)}`}
                          </td>
                        </tr>
                      ))}
                      <tr className="tour-breakdown-total">
                        <td>{t(lang, "Total (approximate)", "Итого (примерно)", "Барлығы (шамамен)")}</td>
                        <td>{priceRange}</td>
                      </tr>
                    </tbody>
                  </table>
                  {q.estimate.unpricedPlaces.length > 0 && (
                    <p className="platform-warning">
                      {t(lang, "Entrance price not found for", "Цена входа не найдена для", "Кіру бағасы табылмады")}: {q.estimate.unpricedPlaces.join(", ")}.{" "}
                      {t(lang, "Not included above — you pay it on site.", "В сумму не включено — оплачивается на месте.", "Сомаға кірмейді — орнында төленеді.")}
                    </p>
                  )}
                  <p className="tour-disclaimer">
                    {t(
                      lang,
                      `Why a range? Entrance fees, traffic and choices on the day can change the cost. You prepay ${depositPercent}% of the upper amount now (${money(q.estimate.depositMinor, q.estimate.currency)}); the rest is settled after the tour based on actual costs.`,
                      `Почему диапазон? Входные билеты, пробки и решения в день поездки влияют на сумму. Сейчас вы вносите ${depositPercent}% от верхней границы (${money(q.estimate.depositMinor, q.estimate.currency)}), остаток — после тура по факту.`,
                      `Неге аралық? Кіру бағасы, кептеліс және сол күнгі шешімдер сомаға әсер етеді. Қазір жоғарғы соманың ${depositPercent}% төлейсіз (${money(q.estimate.depositMinor, q.estimate.currency)}), қалғаны — турдан кейін нақты шығын бойынша.`,
                    )}
                  </p>
                </>
              )}
              <p className="hub-caption">
                {t(lang, "Prefer to talk first?", "Хотите сначала обсудить?", "Алдымен сөйлескіңіз келе ме?")}{" "}
                <Link href={`${plannerHandoff(draft)}&request=booking`}>
                  {t(lang, "Send this plan to our team without booking", "Отправьте план команде без бронирования", "Жоспарды командаға брондаусыз жіберіңіз")} →
                </Link>
              </p>
            </>
          )}

          {step === 6 && !(q && result?.ok) && <div className="skeleton" style={{ height: 160 }} aria-busy="true" />}
          {step === 6 && q && result?.ok && !result.signedIn && (
            <div className="tour-empty">
              <p>
                {t(
                  lang,
                  "Sign in with your email to book — we send you a one-time code, no password needed. Your tour is saved.",
                  "Войдите по email, чтобы забронировать — мы пришлём одноразовый код, пароль не нужен. Ваш тур сохранён.",
                  "Брондау үшін email арқылы кіріңіз — біз бір реттік код жібереміз. Турыңыз сақталды.",
                )}
              </p>
              <Link className="button button-accent" href="/auth/sign-in?next=/build">
                {t(lang, "Sign in to book", "Войти и забронировать", "Кіріп брондау")}
              </Link>
            </div>
          )}
          {step === 6 && q && result?.ok && result.signedIn && (
            <form
              className="tour-form"
              onSubmit={(e) => {
                e.preventDefault();
                setBookingError("");
                startTransition(async () => {
                  const r = await bookTour({
                    placeIds: draft.ids,
                    adults: draft.adults,
                    children: draft.children,
                    startDate: draft.startDate,
                    guideId: draft.guideId,
                    language: lang,
                    name: contact.name,
                    phone: contact.phone,
                    notes: contact.notes,
                    acceptTerms: contact.accept,
                  });
                  if (!r.ok) return setBookingError(r.error);
                  try {
                    localStorage.removeItem(DRAFT_KEY);
                    sessionStorage.removeItem(STEP_KEY);
                  } catch {
                    /* ignore */
                  }
                  router.push(`/bookings/${r.id}#conversation`);
                });
              }}
            >
              <div className="row">
                <label>
                  {t(lang, "Full name", "Имя и фамилия", "Аты-жөні")}
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    value={contact.name}
                    onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                  />
                </label>
                <label>
                  {t(lang, "Phone / WhatsApp", "Телефон / WhatsApp", "Телефон / WhatsApp")}
                  <input
                    required
                    minLength={5}
                    maxLength={40}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+7 7__ ___ __ __"
                    value={contact.phone}
                    onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                  />
                </label>
              </div>
              <label>
                {t(lang, "Notes for the guide (optional)", "Пожелания гиду (необязательно)", "Гидке тілектер (міндетті емес)")}
                <textarea rows={2} maxLength={1000} value={contact.notes} onChange={(e) => setContact((c) => ({ ...c, notes: e.target.value }))} />
              </label>
              <p className="platform-muted">
                {cardPayments
                  ? t(lang, "Prepayment online (PayPal or card) or by Kaspi transfer", "Предоплата онлайн (PayPal или карта) или переводом Kaspi", "Алдын ала төлем онлайн (PayPal немесе карта) не Kaspi аударымы")
                  : t(
                      lang,
                      "Prepayment by Kaspi or bank transfer (details on the next page)",
                      "Предоплата переводом Kaspi или на счёт (реквизиты на следующей странице)",
                      "Kaspi немесе банк аударымымен алдын ала төлем (деректемелер келесі бетте)",
                    )}
                : <strong>{money(q.estimate.depositMinor, q.estimate.currency)}</strong> ({depositPercent}%{" "}
                {t(lang, "of the upper estimate", "от верхней границы оценки", "жоғарғы бағадан")}).
              </p>
              <label className="platform-check" style={{ display: "flex", gap: 8, fontWeight: 400 }}>
                <input type="checkbox" required checked={contact.accept} onChange={(e) => setContact((c) => ({ ...c, accept: e.target.checked }))} />
                <span>
                  {t(lang, "I accept the", "Я принимаю", "Мен келісемін:")}{" "}
                  <Link href="/terms" target="_blank">
                    {t(lang, "terms", "условия", "шарттар")}
                  </Link>{" "}
                  {t(lang, "and the", "и", "және")}{" "}
                  <Link href="/privacy" target="_blank">
                    {t(lang, "privacy policy", "политику конфиденциальности", "құпиялылық саясаты")}
                  </Link>
                </span>
              </label>
              {bookingError && (
                <p role="alert" className="tour-error">
                  {bookingError}
                </p>
              )}
              <button className="button button-accent" disabled={pending}>
                {pending
                  ? "…"
                  : t(
                      lang,
                      cardPayments ? "Confirm and continue to payment" : "Book and get payment details",
                      cardPayments ? "Подтвердить и перейти к оплате" : "Забронировать и получить реквизиты",
                      cardPayments ? "Растау және төлемге өту" : "Брондау және деректемелерді алу",
                    )}
              </button>
            </form>
          )}

          {stepError && (
            <p role="alert" className="tour-error">
              {stepError}
            </p>
          )}
          <div className="tour-nav">
            {step > 1 ? (
              <button type="button" className="button button-outline" onClick={() => go((step - 1) as Step)}>
                ← {t(lang, "Back", "Назад", "Артқа")}
              </button>
            ) : (
              <span />
            )}
            {step < 6 && (
              <button type="button" className="button button-accent" onClick={() => go((step + 1) as Step)}>
                {nextLabel} →
              </button>
            )}
          </div>
        </section>
        <aside className="tour-aside">{summary}</aside>
      </div>
      {step < 6 && (
        <div className="tour-mobilebar">
          <div>
            <small>
              {selected.length}/{maxPlaces} · {t(lang, "approx.", "примерно", "шамамен")}
            </small>
            <strong>{!selected.length ? "—" : (priceRange ?? "…")}</strong>
          </div>
          <button type="button" className="button button-accent" onClick={() => go((step + 1) as Step)}>
            {nextLabel} →
          </button>
        </div>
      )}
    </>
  );
}
