import { z } from "zod";
import { boundedBody } from "@/lib/updates/body";
import { capturePaypalOrder, paypalProvider } from "@/lib/payments/paypal";
import { applyPaymentEvent } from "@/lib/tours/payments";

export const runtime = "nodejs";

const payload = z.object({
  event_type: z.string(),
  resource: z
    .object({
      id: z.string().optional(),
      supplementary_data: z.object({ related_ids: z.object({ order_id: z.string().optional() }).optional() }).optional(),
    })
    .passthrough(),
});

/**
 * Optional PayPal webhook (backup for buyers who close the tab before returning to the site).
 * The body is never trusted: we only take the order id from it and re-read the order from PayPal's API
 * with our own credentials, so a forged call can at most trigger a harmless re-check.
 */
export async function POST(request: Request) {
  if (!paypalProvider.configured()) return Response.json({ error: "PayPal not configured." }, { status: 503 });
  let orderId = "";
  try {
    const p = payload.parse(JSON.parse(await boundedBody(new Response(request.body), 200_000)));
    if (p.event_type === "CHECKOUT.ORDER.APPROVED" || p.event_type === "CHECKOUT.ORDER.COMPLETED") orderId = p.resource.id || "";
    else if (p.event_type.startsWith("PAYMENT.CAPTURE.")) orderId = p.resource.supplementary_data?.related_ids?.order_id || "";
  } catch {
    return Response.json({ error: "Invalid payload." }, { status: 400 });
  }
  if (!/^[A-Z0-9]{5,40}$/.test(orderId)) return Response.json({ received: true, outcome: "ignored" });
  try {
    const event = await capturePaypalOrder(orderId);
    const outcome = await applyPaymentEvent("paypal", event);
    return Response.json({ received: true, outcome });
  } catch {
    return Response.json({ error: "Needs retry." }, { status: 500 });
  }
}
