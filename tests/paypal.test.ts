import { test } from "node:test";
import assert from "node:assert/strict";
import { convertFromKzt, parseNbkRates } from "../lib/payments/fx-core";
import { orderToEvent } from "../lib/payments/paypal-core";

test("parses National Bank of Kazakhstan rates with quantity", () => {
  const xml = `<rates><item><title>USD</title><description>512.40</description><quant>1</quant></item>
  <item><title>AMD</title><description>12.75</description><quant>10</quant></item></rates>`;
  const r = parseNbkRates(xml);
  assert.equal(r.USD, 512.4);
  assert.equal(r.AMD, 1.275);
});

test("tenge to dollars rounds up to the cent, never zero", () => {
  assert.equal(convertFromKzt(5_124_000, 512.4), 10_000); // 51 240 ₸ = $100.00
  assert.equal(convertFromKzt(5_124_001, 512.4), 10_001);
  assert.equal(convertFromKzt(1, 512.4), 1);
});

test("completed PayPal order becomes a paid event built from PayPal's own data", () => {
  const e = orderToEvent({
    id: "5O190127TN364715T",
    status: "COMPLETED",
    links: [],
    purchase_units: [
      { custom_id: "tb_abc12345", payments: { captures: [{ id: "3C679366HH908993F", status: "COMPLETED", amount: { currency_code: "USD", value: "100.05" } }] } },
    ],
  });
  assert.deepEqual(e, {
    kind: "paid",
    eventId: "capture:3C679366HH908993F",
    bookingId: "tb_abc12345",
    sessionId: "5O190127TN364715T",
    paymentId: "3C679366HH908993F",
    amountMinor: 10005,
    currency: "USD",
    livemode: false,
  });
});

test("an order that is not captured is not treated as paid", () => {
  const pending = orderToEvent({
    id: "X1",
    status: "COMPLETED",
    links: [],
    purchase_units: [{ custom_id: "tb_abc12345", payments: { captures: [{ id: "C1", status: "PENDING", amount: { currency_code: "USD", value: "1.00" } }] } }],
  });
  assert.equal(pending.kind, "ignored");
  assert.equal(orderToEvent({ id: "X2", status: "APPROVED", links: [], purchase_units: [] }).kind, "ignored");
  assert.equal(orderToEvent({ id: "X3", status: "VOIDED", links: [], purchase_units: [{ custom_id: "tb_abc12345" }] }).kind, "failed");
});
