import { z } from "zod";
import type { PaymentEvent } from "./types";

/** Pure PayPal helpers (no server-only imports, unit-tested). */
const money = z.object({ currency_code: z.string(), value: z.string() });
const capture = z.object({ id: z.string(), status: z.string(), amount: money.optional() });
export const orderSchema = z.object({
  id: z.string(),
  status: z.string(),
  links: z.array(z.object({ href: z.string(), rel: z.string() })).default([]),
  purchase_units: z
    .array(
      z.object({
        custom_id: z.string().optional(),
        reference_id: z.string().optional(),
        payments: z.object({ captures: z.array(capture).default([]) }).optional(),
      }),
    )
    .default([]),
});
export type PaypalOrder = z.infer<typeof orderSchema>;

const toMinor = (value: string) => Math.round(Number(value) * 100);

/** Pure: turns a PayPal order into a PaymentEvent. Exported for tests. */
export function orderToEvent(order: PaypalOrder, livemode = false): PaymentEvent {
  const unit = order.purchase_units[0];
  const done = unit?.payments?.captures.find((c) => c.status === "COMPLETED");
  const bookingId = unit?.custom_id || unit?.reference_id || "";
  if (order.status !== "COMPLETED" || !done?.amount) {
    if (order.status === "VOIDED") return { kind: "failed", eventId: `order:${order.id}:voided`, bookingId, sessionId: order.id };
    return { kind: "ignored", eventId: `order:${order.id}:${order.status}` };
  }
  return {
    kind: "paid",
    eventId: `capture:${done.id}`,
    bookingId,
    sessionId: order.id,
    paymentId: done.id,
    amountMinor: toMinor(done.amount.value),
    currency: done.amount.currency_code.toUpperCase(),
    livemode,
  };
}
