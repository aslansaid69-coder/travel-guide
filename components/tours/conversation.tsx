"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { pick, useLanguage } from "@/components/hub/language";
type Message = {
  id: string;
  author: "client" | "team";
  body: string;
  created_at: string;
};
export function BookingConversation({
  id,
  team = false,
}: {
  id: string;
  team?: boolean;
}) {
  const { lang } = useLanguage(),
    t = (en: string, ru: string, kk: string) => pick(lang, { en, ru, kk });
  const [messages, setMessages] = useState<Message[]>([]),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loaded, setLoaded] = useState(false);
  const retry = useRef<{ text: string; id: string } | null>(null);
  const read = useCallback(
    async (signal?: AbortSignal) => {
      const r = await fetch(`/api/bookings/${id}/messages`, {
        cache: "no-store",
        signal,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to load messages.");
      if (!signal?.aborted) {
        setMessages(d.messages);
        setLoaded(true);
      }
    },
    [id],
  );
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (!document.hidden)
        void read(controller.signal).catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    };
    refresh();
    const timer = setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [read]);
  return (
    <section
      className="tour-card booking-conversation"
      id="conversation"
      aria-labelledby="conversation-title"
    >
      <p className="eyebrow">ALMATY WITH LOVE · TRAVEL TEAM</p>
      <h2 id="conversation-title">
        {t("Your private conversation", "Ваш личный чат", "Жеке әңгімеңіз")}
      </h2>
      <p>
        {t(
          "Discuss your route, availability and payment with our team here. A message does not confirm a booking or a payment.",
          "Обсудите маршрут, наличие мест и оплату с командой. Сообщение не подтверждает бронь или оплату.",
          "Маршрут, қолжетімділік және төлемді командамен талқылаңыз. Хабарлама бронь не төлемді растамайды.",
        )}
      </p>
      <div
        className="booking-thread"
        role="log"
        aria-label="Booking conversation"
      >
        {!loaded && (
          <p role="status">
            {t(
              "Loading messages…",
              "Загрузка сообщений…",
              "Хабарламалар жүктелуде…",
            )}
          </p>
        )}
        {loaded && !messages.length && (
          <p>
            {t(
              "Your conversation is ready. Tell the team what you need.",
              "Чат готов. Напишите команде, что вам нужно.",
              "Чат дайын. Командаға не қажет екенін жазыңыз.",
            )}
          </p>
        )}
        {messages.map((m) => (
          <article
            key={m.id}
            className={`booking-message booking-message-${m.author}`}
          >
            <strong>
              {m.author === "team"
                ? "Almaty with Love · Team"
                : t("Traveller", "Путешественник", "Саяхатшы")}
            </strong>
            <p>{m.body}</p>
            <time dateTime={m.created_at}>
              {new Date(m.created_at).toLocaleString(
                lang === "en" ? "en-GB" : lang === "ru" ? "ru-RU" : "kk-KZ",
                {
                  timeZone: "Asia/Almaty",
                  dateStyle: "medium",
                  timeStyle: "short",
                },
              )}
            </time>
          </article>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !text.trim()) return;
          setBusy(true);
          setError("");
          const attempt =
            retry.current?.text === text
              ? retry.current
              : { text, id: crypto.randomUUID() };
          retry.current = attempt;
          try {
            const r = await fetch(`/api/bookings/${id}/messages`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ body: text, clientId: attempt.id }),
            });
            const d = await r.json();
            if (!r.ok) throw new Error(d.error);
            setMessages(d.messages);
            setLoaded(true);
            setText("");
            retry.current = null;
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {team
            ? "Reply to traveller"
            : t("Message the team", "Написать команде", "Командаға жазу")}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
            maxLength={4000}
            rows={3}
          />
        </label>
        <p className="hub-caption">
          {t(
            "Never send card numbers, security codes or passwords. Replies appear here automatically while this page is open.",
            "Не отправляйте номера карт, коды и пароли. Ответы появляются автоматически, пока страница открыта.",
            "Карта нөмірін, код не құпиясөз жібермеңіз. Жауаптар осы бетте автоматты көрінеді.",
          )}
        </p>
        <button
          className="button button-accent"
          disabled={busy || !text.trim()}
        >
          {busy
            ? t("Sending…", "Отправка…", "Жіберілуде…")
            : t("Send message", "Отправить", "Жіберу")}
        </button>
        <button
          className="button"
          type="button"
          onClick={() =>
            void read()
              .then(() => setError(""))
              .catch((e) => setError(e.message))
          }
        >
          {t("Refresh", "Обновить", "Жаңарту")}
        </button>
      </form>
      {error && (
        <p role="alert" className="platform-warning">
          {error}
        </p>
      )}
    </section>
  );
}
