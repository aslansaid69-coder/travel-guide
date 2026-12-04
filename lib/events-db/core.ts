import { z } from "zod";

/**
 * Pure helpers for the events table (no server imports; unit-tested).
 * Almaty is UTC+5 all year (since March 2024).
 */
export const ALMATY_OFFSET = "+05:00";
export const EVENT_CATEGORIES = ["Music", "Theatre", "Stand-up", "Exhibition", "Sport", "Kids", "Outdoors", "Food", "Festival", "Local events"] as const;

/** "2026-12-05" or "2026-12-05 19:00" / "2026-12-05T19:00" (Almaty time) or a full ISO string → Date. */
export function parseAlmatyDate(value: string): { date: Date; dateOnly: boolean } | null {
  const v = value.trim();
  let iso: string;
  let dateOnly = false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    iso = `${v}T00:00:00${ALMATY_OFFSET}`;
    dateOnly = true;
  } else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(v)) iso = `${v.replace(" ", "T")}:00${ALMATY_OFFSET}`;
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)) iso = v;
  else return null;
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return null;
  // Reject impossible calendar dates like 2026-02-31 (JS would roll them over).
  if (new Date(`${v.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) !== v.slice(0, 10)) return null;
  return { date, dateOnly };
}

/** The Almaty calendar day of a moment, YYYY-MM-DD. */
export function almatyDate(d: Date) {
  return new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
}
/** Almaty local time as "YYYY-MM-DDTHH:MM:SS+05:00". */
export function almatyIso(d: Date) {
  return new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 19) + ALMATY_OFFSET;
}

/** When an event stops being "upcoming". */
export function expiresAt(start: Date, end: Date | null, dateOnly: boolean) {
  if (end) return dateOnly ? new Date(new Date(`${almatyDate(end)}T23:59:59${ALMATY_OFFSET}`)) : end;
  if (dateOnly) return new Date(`${almatyDate(start)}T23:59:59${ALMATY_OFFSET}`);
  return start;
}

/** Same title + same Almaty day + same venue = the same event, whatever the source. */
export function dedupeKey(title: string, start: Date, place: string) {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/\bin almaty\b|в алматы|алматыда/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "");
  // Venue name only (before the first comma): sources differ in how much address they add.
  return `${norm(title).slice(0, 80)}|${almatyDate(start)}|${norm(place.split(",")[0]).slice(0, 24)}`;
}

/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, commas/newlines inside quotes, ; or , separators). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] || "";
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const httpsUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/i.test(v), "must start with https://")
  .transform((v) => v || undefined);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/** One event as typed by a person (admin form or CSV row). */
export const eventInputSchema = z
  .object({
    title: z.string().trim().min(2, "title is required").max(300),
    titleRu: optText(300),
    start: z.string().trim().min(1, "start date is required"),
    end: optText(40),
    place: z.string().trim().min(2, "place is required").max(300),
    category: z.string().trim().max(60).optional().transform((v) => v || "Local events"),
    description: optText(3000),
    descriptionRu: optText(3000),
    url: httpsUrl.optional(),
    image: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .refine((v) => !v || /^https:\/\/\S+$/.test(v) || /^\/images\/[\w/.-]+$/.test(v), "image must be https:// or /images/…")
      .transform((v) => v || undefined),
    price: optText(120),
  })
  .transform((v, ctx) => {
    const start = parseAlmatyDate(v.start);
    if (!start) {
      ctx.addIssue({ code: "custom", path: ["start"], message: "use YYYY-MM-DD or YYYY-MM-DD HH:MM" });
      return z.NEVER;
    }
    const end = v.end ? parseAlmatyDate(v.end) : null;
    if (v.end && !end) {
      ctx.addIssue({ code: "custom", path: ["end"], message: "use YYYY-MM-DD or YYYY-MM-DD HH:MM" });
      return z.NEVER;
    }
    if (end && end.date < start.date) {
      ctx.addIssue({ code: "custom", path: ["end"], message: "end is before start" });
      return z.NEVER;
    }
    return { ...v, startsAt: start.date, endsAt: end?.date ?? null, dateOnly: start.dateOnly };
  });
export type EventInput = z.infer<typeof eventInputSchema>;

export const CSV_COLUMNS = ["title", "title_ru", "start", "end", "place", "category", "description", "url", "image", "price"] as const;

/** CSV text → valid events + a readable error per bad row (row numbers as in a spreadsheet). */
export function eventsFromCsv(text: string) {
  const rows = parseCsv(text);
  if (!rows.length) return { events: [] as EventInput[], errors: ["The file is empty."] };
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  if (!header.includes("title") || !header.includes("start") || !header.includes("place"))
    return { events: [], errors: [`The first row must be a header with at least: title, start, place. Columns: ${CSV_COLUMNS.join(", ")}.`] };
  const events: EventInput[] = [];
  const errors: string[] = [];
  rows.slice(1, 1001).forEach((cells, i) => {
    const get = (k: string) => {
      const idx = header.indexOf(k);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const r = eventInputSchema.safeParse({
      title: get("title"),
      titleRu: get("title_ru"),
      start: get("start"),
      end: get("end"),
      place: get("place"),
      category: get("category"),
      description: get("description"),
      url: get("url"),
      image: get("image"),
      price: get("price"),
    });
    if (r.success) events.push(r.data);
    else errors.push(`Row ${i + 2}: ${r.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
  });
  if (rows.length > 1001) errors.push("Only the first 1000 rows were read.");
  return { events, errors };
}

/** Status shown to staff: archived rows, rows past their end ("expired", waiting for the nightly job), or upcoming. */
export function displayStatus(status: string, expires: Date, now = new Date()) {
  if (status === "archived") return "archived";
  return expires < now ? "expired" : "upcoming";
}
