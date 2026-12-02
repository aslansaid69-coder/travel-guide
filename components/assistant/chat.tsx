"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle, Send, UserRound, X } from "lucide-react";
import { pick, useLanguage } from "@/components/hub/language";

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  tools?: string[];
  error?: boolean;
};
type Event =
  | { type: "start"; conversationId: string }
  | { type: "text"; delta: string }
  | { type: "tool"; name: string }
  | {
      type: "action";
      action: {
        type: "add_to_tour";
        placeId: string;
        name: string;
        slug: string;
      };
    }
  | { type: "done"; tools?: string[] }
  | { type: "error"; message: string };

const DRAFT_KEY = "almaty-tour-draft";
const CONV_KEY = "almaty-assistant-conversation";
const LOG_KEY = "almaty-assistant-log";
const HINT_KEY = "almaty-assistant-hint";
export const CHAT_NAME = "Almaty with Love Chat";
const TOOL_LABEL: Record<string, { en: string; ru: string; kk: string }> = {
  search_places: {
    en: "Searching our places…",
    ru: "Ищу места…",
    kk: "Орындарды іздеуде…",
  },
  estimate_tour: {
    en: "Calculating an approximate price…",
    ru: "Считаю примерную цену…",
    kk: "Бағаны есептеуде…",
  },
  find_guides: {
    en: "Checking guides…",
    ru: "Подбираю гидов…",
    kk: "Гидтерді іздеуде…",
  },
  add_to_tour: {
    en: "Adding to your tour…",
    ru: "Добавляю в тур…",
    kk: "Турға қосуда…",
  },
};

/** Adds a place to the tour builder draft stored in localStorage (same format as /build). */
function addToDraft(placeId: string) {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") || {
      ids: [],
      adults: 2,
      children: 0,
      startDate: "",
      guideId: "",
    };
    if (!d.ids.includes(placeId)) d.ids = [...d.ids, placeId].slice(0, 6);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        ids: [placeId],
        adults: 2,
        children: 0,
        startDate: "",
        guideId: "",
      }),
    );
  }
}

/** Renders plain text with /places/… and /build links; never injects HTML. */
function Rich({ text }: { text: string }) {
  const parts = text.split(
    /(https:\/\/[^\s<>]+|\/(?:places\/[a-z0-9-]+|build(?:\?add=[a-zA-Z0-9_%-]+)?|guides(?:\/[A-Za-z0-9_-]+)?|plan|#(?:live|events)))/g,
  );
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          p.startsWith("https://") ? (
            <a key={i} href={p} target="_blank" rel="noopener noreferrer">
              {p}
            </a>
          ) : (
            <Link key={i} href={p}>
              {p}
            </Link>
          )
        ) : (
          <span key={i}>{p.replace(/\*\*(.+?)\*\*/g, "$1")}</span>
        ),
      )}
    </>
  );
}

export function AssistantChat() {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [hint, setHint] = useState(false);
  const [pageTopic, setPageTopic] = useState("");
  const pathname = usePathname() || "/";
  const end = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);
  // Keep the chat across page reloads in this tab (no server or cookie involved).
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(LOG_KEY) || "[]") as ChatMessage[];
      if (Array.isArray(saved) && saved.length) setMessages(saved.slice(-30));
    } catch {
      /* storage unavailable */
    }
  }, []);
  useEffect(() => {
    if (busy) return;
    try {
      sessionStorage.setItem(LOG_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      /* storage unavailable */
    }
  }, [messages, busy]);
  // A one-time, dismissible "need help?" hint so visitors know the chat exists.
  useEffect(() => {
    if (open) return;
    let seen = "1";
    try {
      seen = sessionStorage.getItem(HINT_KEY) || "";
    } catch {
      /* storage unavailable */
    }
    if (seen) return;
    const timer = setTimeout(() => setHint(true), 7000);
    return () => clearTimeout(timer);
  }, [open]);
  // What page is the visitor on? Used for one page-specific suggestion.
  useEffect(() => {
    const h1 = pathname.startsWith("/places/")
      ? document.querySelector("main h1, h1")?.textContent?.trim() || ""
      : "";
    setPageTopic(h1.slice(0, 80));
  }, [pathname, open]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const t = (en: string, ru: string, kk: string) => pick(lang, { en, ru, kk });
  const dismissHint = () => {
    setHint(false);
    try {
      sessionStorage.setItem(HINT_KEY, "1");
    } catch {
      /* storage unavailable */
    }
  };
  const toggle = () => {
    dismissHint();
    setOpen(!open);
  };
  const pageSuggestion = pageTopic
    ? t(
        `Tell me about ${pageTopic}: price and how to get there`,
        `Расскажи про ${pageTopic}: цена и как добраться`,
        `${pageTopic} туралы айтып бер: бағасы және қалай жетуге болады`,
      )
    : pathname.startsWith("/build")
      ? t("How do I book this tour?", "Как забронировать этот тур?", "Бұл турды қалай брондаймын?")
      : pathname.startsWith("/guides")
        ? t("Which guide speaks English?", "Какой гид говорит по-английски?", "Қай гид ағылшынша сөйлейді?")
        : "";
  const suggestions = [
    ...(pageSuggestion ? [pageSuggestion] : []),
    t(
      "Weather today and what to wear?",
      "Какая погода и что надеть?",
      "Ауа райы қандай, не кию керек?",
    ),
    t(
      "Upcoming events in Almaty",
      "Ближайшие события в Алматы",
      "Алдағы іс-шаралар",
    ),
    t(
      "A day in the mountains — what do you suggest?",
      "Куда поехать в горы на один день?",
      "Тауға бір күнге қайда баруға болады?",
    ),
    t(
      "Price for Kok-Tobe, Shymbulak and Medeu for 2 people",
      "Сколько стоит тур Кок-Тобе, Шымбулак и Медеу на двоих?",
      "Көктөбе, Шымбұлақ және Медеу екі адамға қанша тұрады?",
    ),
  ];

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);
    setStatus("");
    setMessages((m) => [
      ...m,
      { role: "user", text: message },
      { role: "assistant", text: "" },
    ]);
    const update = (fn: (last: ChatMessage) => ChatMessage) =>
      setMessages((m) => [...m.slice(0, -1), fn(m[m.length - 1])]);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          language: lang,
          conversationId: sessionStorage.getItem(CONV_KEY) || undefined,
        }),
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          data.error ||
            t(
              "The assistant is unavailable right now.",
              "Помощник сейчас недоступен.",
              "Көмекші қазір қолжетімсіз.",
            ),
        );
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as Event;
          if (e.type === "start")
            sessionStorage.setItem(CONV_KEY, e.conversationId);
          else if (e.type === "text") {
            setStatus("");
            update((last) => ({ ...last, text: last.text + e.delta }));
          } else if (e.type === "tool")
            setStatus(pick(lang, TOOL_LABEL[e.name] || { en: "Working…" }));
          else if (e.type === "action") {
            addToDraft(e.action.placeId);
            setAdded((a) => [...a, e.action.name]);
          } else if (e.type === "done")
            update((last) => ({ ...last, tools: e.tools }));
          else if (e.type === "error")
            update((last) => ({
              ...last,
              text: last.text || e.message,
              error: true,
            }));
        }
      }
    } catch (error) {
      update((last) => ({
        ...last,
        text: (error as Error).message,
        error: true,
      }));
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  // Staff pages have their own tools; the public chat would cover admin buttons.
  if (pathname.startsWith("/admin")) return null;
  const online = t("Online · answers from this website", "Онлайн · отвечает по данным сайта", "Онлайн · сайт деректерімен жауап береді");

  return (
    <>
      <div className="platform-assistant">
        {hint && !open && (
          <div className="assistant-hint" role="status">
            <button className="assistant-hint-text" onClick={toggle}>
              {t(
                "👋 Questions about Almaty? Ask our travel chat",
                "👋 Вопросы об Алматы? Спросите в нашем чате",
                "👋 Алматы туралы сұрақ бар ма? Чатқа жазыңыз",
              )}
            </button>
            <button aria-label={t("Hide", "Скрыть", "Жасыру")} onClick={dismissHint}>
              <X size={14} />
            </button>
          </div>
        )}
        <button
          className="button button-accent assistant-launcher"
          aria-expanded={open}
          aria-controls="travel-assistant"
          onClick={toggle}
        >
          {open ? <X size={18} /> : <MessageCircle size={19} />}
          {open ? (
            t("Close chat", "Закрыть чат", "Чатты жабу")
          ) : (
            <span className="assistant-launcher-label">
              <strong>{t("Travel chat", "Чат-помощник", "Саяхат чаты")}</strong>
              <small>Almaty with Love</small>
            </span>
          )}
        </button>
      </div>
      {open && (
        <section
          id="travel-assistant"
          className="platform-assistant-panel assistant-panel"
          aria-label={CHAT_NAME}
        >
          <div className="assistant-head">
            <span className="assistant-avatar" aria-hidden="true">
              <MessageCircle size={20} />
            </span>
            <div>
              <h2>{CHAT_NAME}</h2>
              <p className="assistant-online">
                <span className="assistant-dot" aria-hidden="true" />
                {online}
              </p>
            </div>
            <button className="assistant-close" aria-label={t("Close chat", "Закрыть чат", "Чатты жабу")} onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </div>
          <div className="assistant-log" aria-live="polite">
            <p className="assistant-msg assistant-assistant">
              {t(
                "Hi! I'm the Almaty with Love travel chat. Ask me about places, prices, weather, events and guides; I answer from this website's latest information. For bookings and special requests our team replies personally.",
                "Здравствуйте! Это чат Almaty with Love. Спросите о местах, ценах, погоде, событиях и гидах — я отвечаю по актуальным данным сайта. По бронированию и особым запросам ответит наша команда.",
                "Сәлеметсіз бе! Бұл Almaty with Love чаты. Орындар, бағалар, ауа райы, іс-шаралар мен гидтер туралы сұраңыз — сайттағы соңғы дерекпен жауап беремін. Брондау бойынша команда жеке жауап береді.",
              )}
            </p>
            {!messages.length &&
              suggestions.map((s) => (
                <button key={s} className="assistant-suggestion" onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            {messages.map((m, i) => (
              <div key={i} className={`assistant-row assistant-row-${m.role}`}>
                <p className={`assistant-msg assistant-${m.role}${m.error ? " assistant-error" : ""}`}>
                  {m.role === "assistant" && !m.text && busy ? (
                    <span className="assistant-typing" aria-label={t("Typing", "Печатает", "Жазып жатыр")}>
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    <Rich text={m.text} />
                  )}
                </p>
                {m.role === "assistant" && m.tools?.includes("no-info") && (
                  <Link className="assistant-cta" href="/plan">
                    <UserRound size={15} />
                    {t(
                      "Write to our team for a personal answer",
                      "Написать команде для личного ответа",
                      "Жеке жауап үшін командаға жазу",
                    )}
                  </Link>
                )}
              </div>
            ))}
            {status && <p className="platform-muted">{status}</p>}
            {added.length > 0 && (
              <p className="review-verified">
                ✓ {t("Added to your tour", "Добавлено в тур", "Турға қосылды")}:{" "}
                {[...new Set(added)].join(", ")} ·{" "}
                <Link href="/build">
                  {t("Open tour builder", "Открыть конструктор", "Құрастырушыны ашу")} →
                </Link>
              </p>
            )}
            <div ref={end} />
          </div>
          <form
            className="assistant-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              maxLength={2000}
              rows={2}
              placeholder={t("Write a message…", "Напишите сообщение…", "Хабарлама жазыңыз…")}
              aria-label={t("Message", "Сообщение", "Хабарлама")}
            />
            <button className="button button-accent" disabled={busy || !input.trim()} aria-label={t("Send", "Отправить", "Жіберу")}>
              <Send size={17} />
            </button>
          </form>
          <div className="assistant-foot">
            <Link href="/plan">
              <UserRound size={14} /> {t("Talk to a person", "Связаться с человеком", "Адаммен сөйлесу")}
            </Link>
            <Link href="/build">{t("Build a tour", "Собрать тур", "Тур құрастыру")}</Link>
            {messages.length > 0 && (
              <button
                onClick={() => {
                  sessionStorage.removeItem(CONV_KEY);
                  sessionStorage.removeItem(LOG_KEY);
                  setMessages([]);
                  setAdded([]);
                }}
              >
                {t("New chat", "Новый чат", "Жаңа чат")}
              </button>
            )}
          </div>
          <p className="hub-caption">
            {t(
              "Prices are approximate and availability needs team confirmation.",
              "Цены примерные, наличие подтверждает команда.",
              "Бағалар шамамен, қолжетімділікті команда растайды.",
            )}
          </p>
        </section>
      )}
    </>
  );
}
