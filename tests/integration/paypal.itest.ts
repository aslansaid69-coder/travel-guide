import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/** Fake PayPal REST API: enough of OAuth, Orders v2 and Captures refund to drive the real code. */
type Order = { id: string; status: string; amount: { currency_code: string; value: string }; custom_id: string; captureId?: string };
const orders = new Map<string, Order>();
const refunds: { capture: string; value: string; requestId: string }[] = [];
let server: Server;

function reply(res: import("node:http").ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}
const orderJson = (o: Order) => ({
  id: o.id,
  status: o.status,
  links: [{ rel: "payer-action", href: `https://www.sandbox.paypal.com/checkoutnow?token=${o.id}` }],
  purchase_units: [
    {
      custom_id: o.custom_id,
      reference_id: o.custom_id,
      ...(o.captureId ? { payments: { captures: [{ id: o.captureId, status: "COMPLETED", amount: o.amount }] } } : {}),
    },
  ],
});

test.before(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = req.url || "";
      if (url === "/v1/oauth2/token") {
        if (req.headers.authorization !== `Basic ${Buffer.from("cid:secret").toString("base64")}`) return reply(res, 401, {});
        return reply(res, 200, { access_token: "tok", expires_in: 32400 });
      }
      if (req.headers.authorization !== "Bearer tok") return reply(res, 401, {});
      if (url === "/v2/checkout/orders" && req.method === "POST") {
        const body = JSON.parse(raw);
        const id = `ORD${orders.size + 1}X${Date.now() % 100000}`;
        const o: Order = { id, status: "PAYER_ACTION_REQUIRED", amount: body.purchase_units[0].amount, custom_id: body.purchase_units[0].custom_id };
        orders.set(id, o);
        return reply(res, 201, orderJson(o));
      }
      let m = /^\/v2\/checkout\/orders\/([A-Z0-9]+)\/capture$/.exec(url);
      if (m) {
        const o = orders.get(m[1]);
        if (!o) return reply(res, 404, {});
        if (o.status === "COMPLETED") return reply(res, 422, { name: "UNPROCESSABLE_ENTITY", details: [{ issue: "ORDER_ALREADY_CAPTURED" }] });
        o.status = "COMPLETED";
        o.captureId = `CAP${o.id}`;
        return reply(res, 201, orderJson(o));
      }
      m = /^\/v2\/checkout\/orders\/([A-Z0-9]+)$/.exec(url);
      if (m) return orders.get(m[1]) ? reply(res, 200, orderJson(orders.get(m[1])!)) : reply(res, 404, {});
      m = /^\/v2\/payments\/captures\/([A-Z0-9]+)\/refund$/.exec(url);
      if (m) {
        refunds.push({ capture: m[1], value: JSON.parse(raw).amount.value, requestId: String(req.headers["paypal-request-id"]) });
        return reply(res, 201, { id: `REF${refunds.length}`, status: "COMPLETED" });
      }
      reply(res, 404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.PAYPAL_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.PAYPAL_CLIENT_ID = "cid";
  process.env.PAYPAL_CLIENT_SECRET = "secret";
  process.env.PAYPAL_FX_RATE = "500"; // fixed test rate: 500 ₸ = 1 USD
  delete process.env.PAYMENT_PROVIDER;
});
test.after(() => server.close());

test("PayPal: tenge booking is charged in USD, captured once, marks the booking paid and refunds proportionally", async () => {
  const { database } = await import("../../lib/db");
  const { createBooking, getBooking } = await import("../../lib/tours/service");
  const { startCheckout, applyPaymentEvent, refundBooking } = await import("../../lib/tours/payments");
  const { capturePaypalOrder } = await import("../../lib/payments/paypal");
  const { paymentProvider } = await import("../../lib/payments");
  const sql = database();
  const user = { id: "it-paypal-user", email: "paypal@example.com" };
  await sql`DELETE FROM payment_events WHERE booking_id IN (SELECT id FROM tour_bookings WHERE user_id=${user.id})`;
  await sql`DELETE FROM tour_booking_events WHERE booking_id IN (SELECT id FROM tour_bookings WHERE user_id=${user.id})`;
  await sql`DELETE FROM tour_payments WHERE booking_id IN (SELECT id FROM tour_bookings WHERE user_id=${user.id})`;
  await sql`DELETE FROM tour_bookings WHERE user_id=${user.id}`;

  assert.equal(paymentProvider().id, "paypal", "PayPal is chosen automatically when its keys are set");
  const start = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const { id } = await createBooking(user, {
    placeIds: ["kok-tobe"], adults: 1, children: 0, startDate: start, language: "en", name: "PayPal Tester", phone: "+7 700 111 2233", acceptTerms: true,
  });
  const b = (await getBooking(id))!;
  assert.equal(b.currency, "KZT");

  const { url } = await startCheckout(b, user);
  assert.match(url, /sandbox\.paypal\.com\/checkoutnow\?token=/);
  const again = await startCheckout(b, user);
  assert.equal(again.url, url, "pressing Pay twice reuses the open PayPal order");
  const pay = (await sql`SELECT * FROM tour_payments WHERE booking_id=${id}`)[0];
  const usd = Math.ceil(b.amount_due_minor / 500);
  assert.equal(pay.provider, "paypal");
  assert.equal(pay.currency, "USD");
  assert.equal(Number(pay.amount_minor), usd);
  assert.equal(Number(pay.booking_amount_minor), b.amount_due_minor);

  // Buyer returns from PayPal: capture → paid. A second return (refresh) captures nothing new.
  const orderId = String(pay.provider_session_id);
  const e1 = await capturePaypalOrder(orderId);
  assert.equal(e1.kind, "paid");
  assert.equal(await applyPaymentEvent("paypal", e1), "paid");
  const e2 = await capturePaypalOrder(orderId);
  assert.equal(await applyPaymentEvent("paypal", e2), "duplicate");
  const paid = (await getBooking(id))!;
  assert.equal(paid.status, "paid");
  assert.equal(paid.paid_minor, b.amount_due_minor, "booking totals stay in tenge");

  // Half refund in tenge → half the dollars back through PayPal; booking refunded total in tenge.
  const half = Math.floor(b.amount_due_minor / 2);
  await refundBooking(id, half, "Customer changed dates", "owner-test");
  assert.equal(refunds.length, 1);
  assert.equal(Number(refunds[0].value), Math.round((half * usd) / b.amount_due_minor) / 100);
  const after = (await getBooking(id))!;
  assert.equal(after.refunded_minor, half);
  assert.equal((await sql`SELECT status FROM tour_payments WHERE booking_id=${id}`)[0].status, "partially_refunded");
});

test("PayPal: an order captured for another booking or a tampered amount never marks a booking paid", async () => {
  const { applyPaymentEvent } = await import("../../lib/tours/payments");
  const { database } = await import("../../lib/db");
  const sql = database();
  const b = (await sql`SELECT id FROM tour_bookings WHERE user_id='it-paypal-user' LIMIT 1`)[0];
  const r = await applyPaymentEvent("paypal", {
    kind: "paid", eventId: "it-paypal-forged", bookingId: String(b.id), sessionId: "NOSUCHORDER", paymentId: "X", amountMinor: 1, currency: "USD", livemode: false,
  });
  assert.equal(r, "unknown-session");
});
