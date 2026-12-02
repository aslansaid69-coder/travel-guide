import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/hub/security";
import { boundedBody } from "@/lib/updates/body";
import { convertFromKzt, kztPer } from "./fx";
import { orderSchema, orderToEvent } from "./paypal-core";
import type { PaymentEvent, PaymentProvider } from "./types";

export { orderToEvent } from "./paypal-core";

/**
 * PayPal Checkout (REST Orders v2). No monthly fee; the sandbox is free. Buyers pay with their
 * PayPal balance or a card. Sandbox by default: live needs PAYPAL_ENV=live AND PAYMENTS_LIVE=true.
 * PayPal cannot charge in tenge, so KZT amounts are converted at the National Bank rate (lib/payments/fx.ts).
 */
export const PAYPAL_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"] as const;

const live = () => process.env.PAYPAL_ENV === "live";
const base = () => process.env.PAYPAL_BASE_URL || (live() ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");
export const paypalCurrency = () => {
  const c = (process.env.PAYPAL_CURRENCY || "USD").toUpperCase();
  return (PAYPAL_CURRENCIES as readonly string[]).includes(c) ? c : "USD";
};

let token: { value: string; until: number } | null = null;
async function accessToken() {
  const id = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw new HttpError(503, "PayPal is not configured yet (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET).");
  if (live() && process.env.PAYMENTS_LIVE !== "true")
    throw new HttpError(503, 'PAYPAL_ENV is "live" but PAYMENTS_LIVE is not "true". Payments stay disabled for safety.');
  if (token && token.until > Date.now()) return token.value;
  let r: Response;
  try {
    r = await fetch(`${base()}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
  } catch {
    throw new HttpError(503, "PayPal is unreachable right now. Please try again.");
  }
  if (!r.ok) throw new HttpError(503, `PayPal rejected the API credentials (HTTP ${r.status}). Check PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET.`);
  const j = z.object({ access_token: z.string(), expires_in: z.number() }).parse(JSON.parse(await boundedBody(r, 50_000)));
  token = { value: j.access_token, until: Date.now() + Math.max(60, j.expires_in - 120) * 1000 };
  return token.value;
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

async function api(path: string, init: { method: "GET" | "POST"; body?: unknown; requestId?: string }) {
  const headers: Record<string, string> = { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" };
  if (init.requestId) headers["PayPal-Request-Id"] = init.requestId.slice(0, 100);
  let r: Response;
  try {
    r = await fetch(`${base()}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
  } catch {
    throw new HttpError(503, "PayPal is unreachable right now. Please try again.");
  }
  const text = await boundedBody(r, 500_000).catch(() => "");
  return { status: r.status, ok: r.ok, json: parseJson(text) };
}

const toValue = (minor: number) => (minor / 100).toFixed(2);

export const paypalProvider: PaymentProvider = {
  id: "paypal",
  label: "PayPal Checkout",
  configured: () => !!process.env.PAYPAL_CLIENT_ID && !!process.env.PAYPAL_CLIENT_SECRET,
  testMode: () => !live(),
  async createCheckout(req) {
    const currency = req.currency.toUpperCase() === "KZT" ? paypalCurrency() : req.currency.toUpperCase();
    if (!(PAYPAL_CURRENCIES as readonly string[]).includes(currency))
      throw new HttpError(503, `PayPal cannot charge in ${req.currency}.`);
    const rate = req.currency.toUpperCase() === "KZT" ? await kztPer(currency) : 1;
    const amountMinor = rate === 1 ? req.amountMinor : convertFromKzt(req.amountMinor, rate);
    const returnUrl = new URL(req.successUrl);
    const r = await api("/v2/checkout/orders", {
      method: "POST",
      requestId: req.idempotencyKey,
      body: {
        intent: "CAPTURE",
        purchase_units: [
          {
            reference_id: req.bookingId,
            custom_id: req.bookingId,
            description: req.title.slice(0, 127),
            soft_descriptor: "ALMATY TOUR",
            amount: { currency_code: currency, value: toValue(amountMinor) },
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: "Almaty with Love",
              shipping_preference: "NO_SHIPPING",
              user_action: "PAY_NOW",
              return_url: `${returnUrl.origin}/api/payments/paypal/return?booking=${encodeURIComponent(req.bookingId)}`,
              cancel_url: req.cancelUrl,
            },
          },
        },
      },
    });
    if (!r.ok) throw new HttpError(503, `PayPal could not start the payment (HTTP ${r.status}). Please try again or pay by transfer.`);
    const order = orderSchema.parse(r.json);
    const url = order.links.find((l) => l.rel === "payer-action" || l.rel === "approve")?.href;
    if (!url) throw new HttpError(503, "PayPal did not return a payment page.");
    return {
      sessionId: order.id,
      url,
      livemode: live(),
      amountMinor,
      currency,
      note: rate === 1 ? undefined : `1 ${currency} = ${rate} KZT (National Bank of Kazakhstan)`,
    };
  },
  async refund(captureId, amountMinor, bookingId, reason) {
    const r = await api(`/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, {
      method: "POST",
      requestId: `refund:${bookingId}:${captureId}:${amountMinor}`,
      body: { amount: { value: toValue(amountMinor), currency_code: paypalCurrency() }, note_to_payer: reason.slice(0, 255) || undefined },
    });
    if (!r.ok) throw new HttpError(503, `PayPal refused the refund (HTTP ${r.status}).`);
    const j = z.object({ id: z.string(), status: z.string() }).parse(r.json);
    return { refundId: j.id, status: j.status.toLowerCase() };
  },
};

/**
 * Captures an approved order (the buyer came back from PayPal). Safe to repeat: an order that is
 * already captured is read back instead. Returns a provider-neutral event built from PayPal's own answer.
 */
export async function capturePaypalOrder(orderId: string): Promise<PaymentEvent> {
  if (!/^[A-Z0-9]{5,40}$/.test(orderId)) throw new HttpError(400, "Invalid PayPal order.");
  let r = await api(`/v2/checkout/orders/${orderId}/capture`, { method: "POST", body: {}, requestId: `capture:${orderId}` });
  if (r.status === 422) r = await api(`/v2/checkout/orders/${orderId}`, { method: "GET" });
  if (!r.ok) throw new HttpError(502, `PayPal could not complete the payment (HTTP ${r.status}).`);
  return orderToEvent(orderSchema.parse(r.json), live());
}

