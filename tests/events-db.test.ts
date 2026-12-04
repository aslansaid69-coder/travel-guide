import test from "node:test";
import assert from "node:assert/strict";
import { almatyDate, almatyIso, dedupeKey, displayStatus, eventsFromCsv, expiresAt, parseAlmatyDate, parseCsv } from "../lib/events-db/core";

test("dates are read as Almaty time (UTC+5)", () => {
  const t = parseAlmatyDate("2026-12-31 19:00")!;
  assert.equal(t.date.toISOString(), "2026-12-31T14:00:00.000Z");
  assert.equal(t.dateOnly, false);
  const d = parseAlmatyDate("2026-12-31")!;
  assert.equal(d.dateOnly, true);
  assert.equal(almatyDate(d.date), "2026-12-31");
  assert.equal(almatyIso(t.date), "2026-12-31T19:00:00+05:00");
  assert.equal(parseAlmatyDate("2026-02-31"), null);
  assert.equal(parseAlmatyDate("31.12.2026"), null);
});

test("expiry: end time, end of the Almaty day for all-day events, else the start", () => {
  const start = parseAlmatyDate("2026-12-31 19:00")!.date;
  assert.equal(expiresAt(start, null, false).toISOString(), start.toISOString());
  const end = parseAlmatyDate("2026-12-31 22:00")!.date;
  assert.equal(expiresAt(start, end, false).toISOString(), end.toISOString());
  const day = parseAlmatyDate("2026-12-31")!.date;
  assert.equal(expiresAt(day, null, true).toISOString(), "2026-12-31T18:59:59.000Z");
});

test("duplicates match across sources: same title, Almaty day and venue", () => {
  const a = dedupeKey("Concert «Zhyl ani 2026» in Almaty", parseAlmatyDate("2026-12-14 19:00")!.date, "Dvorets Respubliki, Ave. Dostyq, 56");
  const b = dedupeKey("concert zhyl ani 2026", parseAlmatyDate("2026-12-14 20:00")!.date, "Dvorets  Respubliki");
  assert.equal(a, b);
  assert.notEqual(a, dedupeKey("Concert Zhyl ani 2026", parseAlmatyDate("2026-12-15 19:00")!.date, "Dvorets Respubliki"));
});

test("CSV: quotes, semicolons, BOM and per-row errors", () => {
  assert.deepEqual(parseCsv('﻿a,b\n"x, y","he said ""hi"""\n'), [["a", "b"], ["x, y", 'he said "hi"']]);
  assert.deepEqual(parseCsv("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
  const { events, errors } = eventsFromCsv(
    "title,start,place,category,url,price\n" +
      'Jazz night,2099-12-20 19:00,"Almaty Jazz Club, Abay 1",Music,https://example.kz/e,from 5 000 ₸\n' +
      "Bad date,20.12.2099,Somewhere,,,\n" +
      "No place,2099-12-21,,,,\n" +
      "Http link,2099-12-22,Venue,,http://insecure.kz,\n",
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].place, "Almaty Jazz Club, Abay 1");
  assert.equal(events[0].price, "from 5 000 ₸");
  assert.equal(errors.length, 3);
  assert.match(errors[0], /^Row 3: start/);
  assert.match(eventsFromCsv("name,date\nx,y").errors[0], /header/);
});

test("status shown to staff", () => {
  const past = new Date(Date.now() - 1000);
  const future = new Date(Date.now() + 86400000);
  assert.equal(displayStatus("upcoming", future), "upcoming");
  assert.equal(displayStatus("upcoming", past), "expired");
  assert.equal(displayStatus("archived", future), "archived");
});
