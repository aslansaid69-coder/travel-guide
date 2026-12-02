import { NextResponse } from "next/server";
import { HttpError, limit } from "@/lib/hub/security";
import { capturePaypalOrder } from "@/lib/payments/paypal";
import { applyPaymentEvent } from "@/lib/tours/payments";
import { siteUrl } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PayPal sends the buyer back here after they approve. We capture the order server-to-server and
 * trust only PayPal's answer (amount, currency, booking id), never the query string.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const booking = url.searchParams.get("booking") || "";
  const order = url.searchParams.get("token") || "";
  if (!/^tb_[a-z0-9]{8,40}$/.test(booking)) return NextResponse.redirect(`${siteUrl}/`, 303);
  const back = (q: string) => NextResponse.redirect(`${siteUrl}/bookings/${booking}${q}`, 303);
  try {
    await limit(request, "paypal-return", 60);
    const event = await capturePaypalOrder(order);
    if (event.kind !== "paid") return back(`?error=${encodeURIComponent("PayPal has not completed the payment yet. If money was taken, it will show here shortly.")}`);
    if (event.bookingId !== booking) return back(`?error=${encodeURIComponent("This PayPal payment belongs to another booking.")}`);
    const outcome = await applyPaymentEvent("paypal", event);
    if (outcome === "mismatch") return back(`?error=${encodeURIComponent("The paid amount did not match. Our team will check it and contact you.")}`);
    return NextResponse.redirect(`${siteUrl}/bookings/${booking}/success`, 303);
  } catch (error) {
    const message = error instanceof HttpError ? error.message : "Could not confirm the PayPal payment. Please refresh in a minute.";
    if (!(error instanceof HttpError)) console.error("[paypal return]", error instanceof Error ? error.message : error);
    return back(`?error=${encodeURIComponent(message)}`);
  }
}
