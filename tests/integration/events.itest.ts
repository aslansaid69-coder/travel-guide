import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../../lib/db";
import { archiveAndPurge, logRun, recordFromTravelEvent, upcomingEvents, upsertEvents, type EventRecord } from "../../lib/events-db/store";
import { parseAlmatyDate } from "../../lib/events-db/core";

const sql = database();
const day = (n: number, time = "19:00") => {
  const d = new Date(Date.now() + n * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
  return parseAlmatyDate(`${d} ${time}`)!.date;
};
const rec = (title: string, start: Date, extra: Partial<EventRecord> = {}): EventRecord => ({
  source: "sxodim", title, category: "Music", place: "Kinopavilon, St. Zenkova, 24", startsAt: start, endsAt: null, dateOnly: false, ...extra,
});

test.before(async () => {
  await sql`DELETE FROM events WHERE title LIKE 'IT %'`;
});

test("import adds new events, merges duplicates, skips past ones and never overwrites staff edits", async () => {
  const r1 = await upsertEvents([rec("IT Stand-up Anar", day(3)), rec("IT Concert A", day(5)), rec("IT Past show", day(-2))]);
  assert.deepEqual(r1, { added: 2, updated: 0, skipped: 1 });
  // Same event again (other source, address shortened, different hour same day) → merged, not duplicated.
  const r2 = await upsertEvents([rec("IT stand-up anar", day(3, "20:00"), { source: "curated", place: "Kinopavilon" })]);
  assert.deepEqual(r2, { added: 0, updated: 1, skipped: 0 });
  assert.equal((await sql`SELECT count(*)::int AS n FROM events WHERE title ILIKE 'IT stand-up anar'`)[0].n, 1);
  // Staff edit protects the row.
  await sql`UPDATE events SET owner_edited=true, title='IT Stand-up Anar (edited)' WHERE title ILIKE 'IT stand-up anar'`;
  const r3 = await upsertEvents([rec("IT Stand-up Anar", day(3))]);
  assert.equal(r3.skipped, 1);
  assert.equal((await sql`SELECT title FROM events WHERE title LIKE 'IT Stand-up Anar%'`)[0].title, "IT Stand-up Anar (edited)");
});

test("public list = upcoming, visible, soonest first", async () => {
  await sql`UPDATE events SET hidden=true WHERE title='IT Concert A'`;
  const list = (await upcomingEvents(500))!.filter((e) => e.title.startsWith("IT "));
  assert.deepEqual(list.map((e) => e.title), ["IT Stand-up Anar (edited)"]);
  assert.match(list[0].startDate, /T\d{2}:00:00\+05:00$/);
  assert.match(list[0].image, /^\/images\//, "category artwork is added");
  await sql`UPDATE events SET hidden=false WHERE title='IT Concert A'`;
});

test("cleanup archives finished events and deletes ones archived over 30 days ago", async () => {
  await sql`UPDATE events SET expires_at=now()-interval '1 hour' WHERE title='IT Concert A'`;
  await upsertEvents([rec("IT Old", day(10))]);
  await sql`UPDATE events SET status='archived', archived_at=now()-interval '31 days', expires_at=now()-interval '31 days' WHERE title='IT Old'`;
  const r = await archiveAndPurge();
  assert.ok(r.archivedTitles.includes("IT Concert A"));
  assert.ok(r.deletedTitles.includes("IT Old"));
  assert.equal((await sql`SELECT status FROM events WHERE title='IT Concert A'`)[0].status, "archived");
  assert.equal((await sql`SELECT count(*)::int AS n FROM events WHERE title='IT Old'`)[0].n, 0);
  // An archived event is not brought back by the next import.
  const again = await upsertEvents([rec("IT Concert A", day(5))]);
  assert.equal(again.skipped, 1);
});

test("job runs are logged with their summary or error", async () => {
  await logRun("events-it", "manual", async () => ({ added: 3 }));
  await assert.rejects(logRun("events-it", "manual", async () => { throw new Error("source down"); }));
  const runs = await sql`SELECT ok, summary, error FROM cron_runs WHERE job='events-it' ORDER BY id DESC LIMIT 2`;
  assert.equal(runs[0].ok, false);
  assert.equal(runs[0].error, "source down");
  assert.equal(runs[1].ok, true);
  assert.equal(runs[1].summary.added, 3);
});

test("events from public sources convert to records (generated art is not stored)", () => {
  const r = recordFromTravelEvent(
    { id: "x", title: "T", startDate: "2099-01-01", place: "P", category: "Music", description: "d", image: "/images/events/music-1.webp", imageAlt: "Music illustration", sourceName: "Sxodim", sourceUrl: "https://sxodim.com/x" },
    "sxodim",
  )!;
  assert.equal(r.dateOnly, true);
  assert.equal(r.image, undefined);
});
