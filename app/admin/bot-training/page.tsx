import Link from "next/link";
import { requirePage } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { likePattern, type SearchParams } from "@/lib/admin/list";
import { Badge, Empty, formatDate, Notice, PageHeader } from "@/components/admin/ui";
import { ConfirmButton, SubmitButton } from "@/components/admin/confirm";
import { dismissQuestion, removeAnswer, saveAnswer } from "./actions";

export const metadata = { title: "Train the bot" };

type Place = { id: string; name: string };
type Entry = Record<string, unknown>;

function AnswerForm({ places, entry, question = "", unansweredId = "" }: { places: Place[]; entry?: Entry; question?: string; unansweredId?: string }) {
  const v = (k: string) => (entry ? String(entry[k] ?? "") : "");
  return (
    <form action={saveAnswer} className="admin-form">
      {entry && <input type="hidden" name="id" value={v("id")} />}
      {unansweredId && <input type="hidden" name="unansweredId" value={unansweredId} />}
      <label>
        Question travellers ask
        <input name="question" required minLength={3} maxLength={300} defaultValue={entry ? v("question") : question} placeholder="Is there parking at Big Almaty Lake?" />
      </label>
      <label>
        Keywords <small>comma separated, any language — e.g. parking, парковка, тұрақ</small>
        <input name="keywords" maxLength={400} defaultValue={v("keywords")} />
      </label>
      <label>
        About a place <small>optional — the answer is also shown whenever this place comes up</small>
        <select name="placeId" defaultValue={v("place_id")}>
          <option value="">— general —</option>
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Answer · English
        <textarea name="answerEn" rows={3} maxLength={2000} defaultValue={v("answer_en")} />
      </label>
      <label>
        Ответ · Русский
        <textarea name="answerRu" rows={3} maxLength={2000} defaultValue={v("answer_ru")} />
      </label>
      <label>
        Жауап · Қазақша
        <textarea name="answerKk" rows={3} maxLength={2000} defaultValue={v("answer_kk")} />
      </label>
      <p className="admin-muted">Write only facts you know. Prices: give the amount, what it covers and the date you checked. Missing languages fall back to English.</p>
      <label className="admin-check">
        <input type="checkbox" name="active" defaultChecked={entry ? Boolean(entry.active) : true} /> Bot may use this answer
      </label>
      <div className="admin-actions">
        <SubmitButton>{entry ? "Save changes" : "Teach the bot"}</SubmitButton>
      </div>
    </form>
  );
}

export default async function BotTraining({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePage("assistant.train", "/admin/bot-training");
  const raw = await searchParams;
  const q = String(raw.q || "").trim();
  const like = likePattern(q);
  const sql = database();
  const [open, entries, placeRows] = await Promise.all([
    sql`SELECT id,question,language,asked_count,last_asked_at,conversation_id FROM assistant_unanswered WHERE status='open' ORDER BY asked_count DESC,last_asked_at DESC LIMIT 50`,
    sql`SELECT k.*,c.data->>'name' AS place FROM assistant_knowledge k LEFT JOIN hub_catalog c ON c.id=k.place_id
        WHERE (${q}='' OR k.question ILIKE ${like} OR k.keywords ILIKE ${like} OR k.answer_en ILIKE ${like} OR k.answer_ru ILIKE ${like})
        ORDER BY k.updated_at DESC LIMIT 200`,
    sql`SELECT id,data->>'name' AS name FROM hub_catalog WHERE status IN ('approved','pending') ORDER BY data->>'name'`,
  ]);
  const places: Place[] = placeRows.map((r) => ({ id: String(r.id), name: String(r.name || r.id) }));
  return (
    <>
      <PageHeader
        title="Train the bot"
        intro="Teach Almaty with Love answers it can't find on the site: parking, transfers, what to wear, extra price details, your own services. When a traveller asks something the bot doesn't know, it says there is no information yet and the question lands here."
      >
        <Link className="admin-button" href="/admin/assistant">
          Conversations & settings →
        </Link>
      </PageHeader>
      <Notice message={raw.notice} tone="ok" />
      <Notice message={raw.error} tone="bad" />

      <section className="admin-card">
        <h2>
          Questions the bot couldn&apos;t answer <Badge tone={open.length ? "warn" : "ok"}>{open.length} open</Badge>
        </h2>
        {open.map((u) => (
          <details key={String(u.id)} className="admin-card">
            <summary>
              <strong>{String(u.question)}</strong>{" "}
              <small>
                {String(u.language).toUpperCase()} · asked {Number(u.asked_count)}× · last {formatDate(u.last_asked_at as string)}
                {u.conversation_id ? (
                  <>
                    {" · "}
                    <Link href={`/admin/assistant/${String(u.conversation_id)}`}>conversation</Link>
                  </>
                ) : null}
              </small>
            </summary>
            <AnswerForm places={places} question={String(u.question)} unansweredId={String(u.id)} />
            <form action={dismissQuestion} className="admin-actions">
              <input type="hidden" name="id" value={String(u.id)} />
              <ConfirmButton variant="default" message="Dismiss this question without answering?">
                Dismiss
              </ConfirmButton>
            </form>
          </details>
        ))}
        {!open.length && <Empty>No open questions. Nice — the bot has answers for everything asked so far.</Empty>}
      </section>

      <div className="admin-two">
        <section className="admin-card">
          <h2>Add an answer</h2>
          <AnswerForm places={places} />
        </section>
        <section>
          <h2>What the bot knows ({entries.length})</h2>
          <form className="admin-filters" action="/admin/bot-training">
            <input name="q" defaultValue={q} placeholder="Search answers" />
            <button className="admin-button">Search</button>
          </form>
          {entries.map((e) => (
            <details key={String(e.id)} className="admin-card">
              <summary>
                <strong>{String(e.question)}</strong>{" "}
                {e.place ? <Badge tone="ok">{String(e.place)}</Badge> : null} {!e.active ? <Badge tone="bad">off</Badge> : null}
                <small style={{ display: "block" }}>{String(e.answer_en || e.answer_ru || e.answer_kk).slice(0, 140)}</small>
              </summary>
              <AnswerForm places={places} entry={e} />
              <form action={removeAnswer} className="admin-actions">
                <input type="hidden" name="id" value={String(e.id)} />
                <ConfirmButton message="Delete this answer? The bot will stop using it.">Delete</ConfirmButton>
              </form>
            </details>
          ))}
          {!entries.length && <Empty>Nothing taught yet. Start with the questions above, or add your own.</Empty>}
        </section>
      </div>
    </>
  );
}
