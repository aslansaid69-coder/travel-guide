import { z } from "zod";
import { itemSchema } from "@/lib/hub/types";
export const manualPlaceSchema = z.object({
  name: z.string().trim().min(2).max(180),
  category: itemSchema.shape.category,
  lat: z
    .union([z.number(), z.string().trim().min(1)])
    .transform(Number)
    .pipe(z.number().min(-90).max(90)),
  lng: z
    .union([z.number(), z.string().trim().min(1)])
    .transform(Number)
    .pipe(z.number().min(-180).max(180)),
  region: z.string().trim().min(1).max(120),
  city: z.string().trim().max(120).default(""),
  description: z.string().trim().max(1800).default(""),
});
export function manualPlace(raw: unknown, id: string, slug: string) {
  const f = manualPlaceSchema.parse(raw);
  return itemSchema.parse({
    ...f,
    id,
    slug,
    status: "pending",
    source: "Owner-provided information",
    duration: 90,
    price: null,
    priceStatus: "unknown",
  });
}
