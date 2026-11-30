import type { TravelEvent } from "./event-core";
export function almatyDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function visibleEvents(
  events: TravelEvent[],
  now = new Date(),
): TravelEvent[] {
  const today = almatyDay(now);
  const seen = new Set<string>();
  return events
    .filter((e) => {
      const end = e.endDate || e.startDate;
      const day = end.length === 10 ? end : almatyDay(new Date(end));
      // Date-only events last through their Almaty calendar day. Timed events
      // expire at their explicit end, or start time when no end was supplied.
      if (
        day < today ||
        (end.length > 10 && new Date(end) < now) ||
        seen.has(e.id)
      )
        return false;
      seen.add(e.id);
      return true;
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}
