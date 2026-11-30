import { z } from "zod";
export const tourDraftSchema = z
  .object({
    ids: z.array(z.string().max(120)).max(12),
    adults: z.number().int().min(1).max(40),
    children: z.number().int().min(0).max(40),
    startDate: z.union([z.literal(""), z.iso.date()]),
    guideId: z.string().max(120),
  })
  .refine((d) => d.adults + d.children <= 40);
export type TourDraft = z.infer<typeof tourDraftSchema>;
export function restoreTourDraft(
  raw: unknown,
  knownIds: string[],
  max: number,
  today: string,
): TourDraft {
  const parsed = tourDraftSchema.safeParse(raw);
  const base = parsed.success
    ? parsed.data
    : { ids: [], adults: 2, children: 0, startDate: "", guideId: "" };
  return {
    ...base,
    ids: [...new Set(base.ids)]
      .filter((id) => knownIds.includes(id))
      .slice(0, max),
    startDate: base.startDate < today ? "" : base.startDate,
  };
}
export function plannerHandoff(d: TourDraft) {
  const q = new URLSearchParams({
    places: d.ids.join(","),
    adults: String(d.adults),
    children: String(d.children),
  });
  if (d.startDate) q.set("date", d.startDate);
  return `/plan?${q}`;
}
