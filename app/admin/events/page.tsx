import Link from "next/link";
import { requirePage } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { likePattern, listParams, offset, PAGE_SIZE, pageHref, type SearchParams } from "@/lib/admin/list";
import { Badge, Empty, Filters, formatDate, Notice, PageHeader, Pagination } from "@/components/admin/ui";
import { ConfirmButton, SubmitButton } from "@/components/admin/confirm";
import { CSV_COLUMNS, displayStatus } from "@/lib/events-db/core";
import { bulkEvents, importCsv, runNow } from "./actions";

export const metadata = { title: "Events" };
export const dynamic = "force-dynamic";
const STATUSES = ["upcoming", "expired", "archived", "hidden"] as const;
const SORTS = { start: "Start date", updated: "Last changed", title: "Title" } as const;

const when = (d: unknown, dateOnly: boolean) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", ...(dateOnly ? {} : { timeStyle: "short" }), timeZone: "Asia/Almaty" }).format(new Date(String(d)));

export default async function EventsAdmin({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePage("events.manage", "/admin/events");
  const raw = await searchParams;
  const p = listParams({ status: "upcoming", ...raw });
  const status = (STATUSES as readonly string[]).includes(p.status) ? p.status : "";
  const sort = typeof raw.sort === "string" && raw.sort in SORTS ? (raw.sort as keyof typeof SORTS) : "start";
  const source = typeof raw.source === "string" ? raw.source.slice(0, 30) : "";
  const sql = database();
  const like = likePattern(p.q);
  const where = sql`(${p.q} = '' OR title ILIKE ${like} OR title_ru ILIKE ${like} OR place ILIKE ${like})
    AND (${source} = '' OR source = ${source})
    AND (${status} = ''
      OR (${status} = 'upcoming' AND status='upcoming' AND expires_at >= now() AND hidden=false)
      OR (${status} = 'expired' AND status='upcoming' AND expires_at < now())
      OR (${status} = 'archived' AND status='archived')
      OR (${status} = 'hidden' AND hidden=true))`;
  const order = sort === "updated" ? sql`updated_at DESC` : sort === "title" ? sql`title` : sql`starts_at`;
  const [rows, count, runs, totals] = await Promise.all([
    sql`SELECT * FROM events WHERE ${where} ORDER BY ${order}, id LIMIT ${PAGE_SIZE} OFFSET ${offset(p)}`,
    sql`SELECT count(*)::int AS n FROM events WHERE ${where}`,
    sql`SELECT * FROM cron_runs WHERE job='events' ORDER BY started_at DESC LIMIT 10`,
    sql`SELECT count(*) FILTER (WHERE status='upcoming' AND expires_at>=now() AND NOT hidden)::int AS upcoming,
               count(*) FILTER (WHERE status='archived')::int AS archived, count(*)::int AS total FROM events`,
  ]);
  const t = totals[0] || {};
  const backHref = pageHref("/admin/events", p, p.page, { sort, source });
  return (
    <>
      <PageHeader
        title="Events"
        intro="Upcoming events appear on the home page, sorted by date. Every night a job archives finished events (deleted for good 30 days later) and imports new ones from Sxodim. Events you add or edit by hand are never overwritten by the import."
      >
        <Link className="admin-button admin-button-primary" href="/admin/events/new">
          + Add event
        </Link>
        <form action={runNow}>
          <SubmitButton variant="default">Run import now</SubmitButton>
        </form>
      </PageHeader>
      <Notice message={typeof raw.notice === "string" ? raw.notice : undefined} tone="ok" />
      <Notice message={typeof raw.error === "string" ? raw.error : undefined} tone="bad" />
      <div className="admin-grid">
        <div className="admin-card admin-stat"><span>Upcoming (public)</span><strong>{Number(t.upcoming || 0)}</strong></div>
        <div className="admin-card admin-stat"><span>Archived</span><strong>{Number(t.archived || 0)}</strong></div>
        <div className="admin-card admin-stat"><span>All stored</span><strong>{Number(t.total || 0)}</strong></div>
      </div>
      <Filters params={p} statuses={STATUSES} placeholder="Search title or place">
        <select name="source" defaultValue={source} aria-label="Source">
          <option value="">All sources</option>
          <option value="sxodim">Sxodim (automatic)</option>
          <option value="manual">Added by hand</option>
          <option value="csv">CSV import</option>
          <option value="curated">Curated list</option>
        </select>
        <select name="sort" defaultValue={sort} aria-label="Sort">
          {Object.entries(SORTS).map(([k, l]) => (
            <option key={k} value={k}>Sort: {l}</option>
          ))}
        </select>
      </Filters>
      <form action={bulkEvents}>
        <input type="hidden" name="back" value={backHref} />
        <div className="admin-actions">
          <span className="admin-muted">Selected:</span>
          <SubmitButton name="action" value="archive" variant="default">Archive</SubmitButton>
          <SubmitButton name="action" value="restore" variant="default">Restore</SubmitButton>
          <SubmitButton name="action" value="hide" variant="default">Hide</SubmitButton>
          <SubmitButton name="action" value="show" variant="default">Show</SubmitButton>
          <ConfirmButton name="action" value="delete" message="Delete the selected events for good? This cannot be undone.">Delete</ConfirmButton>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Select</span></th>
                <th scope="col">Event</th>
                <th scope="col">When (Almaty)</th>
                <th scope="col">Place</th>
                <th scope="col">Status</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = displayStatus(String(r.status), new Date(String(r.expires_at)));
                return (
                  <tr key={String(r.id)}>
                    <td>
                      <input type="checkbox" name="ids" value={String(r.id)} aria-label={`Select ${String(r.title)}`} />
                    </td>
                    <td>
                      <Link href={`/admin/events/${String(r.id)}`}>
                        <strong>{String(r.title)}</strong>
                      </Link>
                      {r.title_ru ? <small style={{ display: "block" }}>{String(r.title_ru)}</small> : null}
                    </td>
                    <td>{when(r.starts_at, !!r.date_only)}</td>
                    <td>{String(r.place)}</td>
                    <td>
                      <Badge tone={st === "upcoming" ? "ok" : st === "expired" ? "warn" : "bad"}>{st}</Badge>{" "}
                      {r.hidden ? <Badge tone="warn">hidden</Badge> : null}
                      {r.owner_edited ? <Badge tone="ok">edited</Badge> : null}
                    </td>
                    <td>
                      {r.source_url ? (
                        <a href={String(r.source_url)} target="_blank" rel="noreferrer">{String(r.source)}</a>
                      ) : (
                        String(r.source)
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </form>
      {!rows.length && <Empty>No events match. Add one, import a CSV or press “Run import now”.</Empty>}
      <Pagination base="/admin/events" params={p} total={Number(count[0]?.n || 0)} />

      <section className="admin-card">
        <h2>Import from CSV (Excel / Google Sheets → File → Download → CSV)</h2>
        <p className="admin-muted">
          First row = column names: <code>{CSV_COLUMNS.join(", ")}</code>. Required: title, start, place. Dates as{" "}
          <code>2026-12-31</code> or <code>2026-12-31 19:00</code> (Almaty time). Duplicates (same title, day and place) are skipped.
        </p>
        <form action={importCsv} className="admin-form">
          <label>
            CSV file
            <input type="file" name="file" accept=".csv,text/csv" />
          </label>
          <label>
            …or paste CSV text
            <textarea name="text" rows={4} placeholder={`title,start,place,category,url\nJazz night,2026-12-20 19:00,Almaty Jazz Club,Music,https://example.kz/event`} />
          </label>
          <SubmitButton>Import</SubmitButton>
        </form>
      </section>

      <section className="admin-card">
        <h2>Job log</h2>
        <p className="admin-muted">Runs every day at 05:00 Almaty time (Vercel Cron), or when you press “Run import now”.</p>
        {runs.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Started</th>
                  <th scope="col">Trigger</th>
                  <th scope="col">Result</th>
                  <th scope="col">What changed</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const s = (r.summary || {}) as { added?: number; updated?: number; archived?: number; deleted?: number; sources?: Record<string, { found: number; added: number; error?: string }> };
                  return (
                    <tr key={String(r.id)}>
                      <td>{formatDate(String(r.started_at))}</td>
                      <td>{String(r.trigger)}</td>
                      <td>{r.ok === null ? <Badge tone="warn">running</Badge> : r.ok ? <Badge tone="ok">ok</Badge> : <Badge tone="bad">failed</Badge>}</td>
                      <td>
                        {r.ok === false
                          ? String(r.error || "")
                          : `+${s.added ?? 0} new, ${s.updated ?? 0} refreshed, ${s.archived ?? 0} archived, ${s.deleted ?? 0} deleted`}
                        {s.sources &&
                          Object.entries(s.sources).map(([k, v]) => (
                            <small key={k} style={{ display: "block" }}>
                              {k}: {v.found} found, {v.added} new{v.error ? ` — ${v.error}` : ""}
                            </small>
                          ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No runs yet.</Empty>
        )}
      </section>
    </>
  );
}
