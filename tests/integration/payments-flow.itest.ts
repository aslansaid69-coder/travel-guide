import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../../lib/db";
import { applyPaymentEvent, expirePendingBookings, recordManualRefund, recordTransferPayment } from "../../lib/tours/payments";
import { getBooking } from "../../lib/tours/service";

/** Step 6 checklist: success, failure, cancel, abandoned, duplicate webhook, manual refund. */
const sql = database();
const est = JSON.stringify({ lines: [], unpricedPlaces: [], days: 1, distanceKm: 1, driveMinutes: 1, visitMinutes: 1 });

async function booking(id: string, expires = "now() + interval '30 minutes'") {
  await sql`DELETE FROM payment_events WHERE booking_id=${id}`;
  await sql`DELETE FROM tour_payments WHERE booking_id=${id}`;
  await sql`DELETE FROM tour_booking_events WHERE booking_id=${id}`;
  await sql`DELETE FROM tour_bookings WHERE id=${id}`;
  await sql.query(
    `INSERT INTO tour_bookings(id,user_id,email,place_ids,adults,start_date,end_date,days,estimate,estimate_min_minor,estimate_max_minor,amount_due_minor,status,expires_at)
     VALUES($1,'it-pay','pay@example.com','["kok-tobe"]',2,current_date+30,current_date+30,1,$2::jsonb,10000,20000,6000,'pending',${expires})`,
    [id, est],
  );
}
async function checkout(bookingId: string, session: string, amount = 6000) {
  await sql`INSERT INTO tour_payments(id,booking_id,provider,provider_session_id,amount_minor,currency) VALUES(${"p_" + session},${bookingId},'stripe',${session},${amount},'KZT')`;
}
const paid = (bookingId: string, session: string, eventId: string, amountMinor = 6000) =>
  applyPaymentEvent("stripe", { kind: "paid", eventId, bookingId, sessionId: session, paymentId: "pi_" + session, amountMinor, currency: "KZT", livemode: false });

test("success: a verified paid event marks the booking paid and logs the webhook", async () => {
  await booking("tb_itpayok000001");
  await checkout("tb_itpayok000001", "cs_ok_1");
  assert.equal(await paid("tb_itpayok000001", "cs_ok_1", "evt_ok_1"), "paid");
  const b = (await getBooking("tb_itpayok000001"))!;
  assert.equal(b.status, "paid");
  assert.equal(b.paid_minor, 6000);
  const log = await sql`SELECT outcome,amount_minor,currency FROM payment_events WHERE event_id='evt_ok_1'`;
  assert.deepEqual({ ...log[0], amount_minor: Number(log[0].amount_minor) }, { outcome: "paid", amount_minor: 6000, currency: "KZT" });
});

test("duplicate: the same webhook delivered twice is applied once", async () => {
  assert.equal(await paid("tb_itpayok000001", "cs_ok_1", "evt_ok_1"), "duplicate");
  assert.equal((await getBooking("tb_itpayok000001"))!.paid_minor, 6000, "not credited twice");
  // A different event for an already-paid checkout never double-credits either.
  assert.equal(await paid("tb_itpayok000001", "cs_ok_1", "evt_ok_2"), "already-paid");
});

test("failure: a declined payment leaves the booking awaiting payment", async () => {
  await booking("tb_itpayfail0001");
  await checkout("tb_itpayfail0001", "cs_fail_1");
  const r = await applyPaymentEvent("stripe", { kind: "failed", eventId: "evt_fail_1", bookingId: "tb_itpayfail0001", sessionId: "cs_fail_1" });
  assert.equal(r, "failed");
  assert.equal((await getBooking("tb_itpayfail0001"))!.status, "pending");
  assert.equal((await sql`SELECT status FROM tour_payments WHERE provider_session_id='cs_fail_1'`)[0].status, "failed");
});

test("tampered amount: a payment for a different amount never marks the booking paid", async () => {
  await booking("tb_itpaybad00001");
  await checkout("tb_itpaybad00001", "cs_bad_1");
  assert.equal(await paid("tb_itpaybad00001", "cs_bad_1", "evt_bad_1", 100), "mismatch");
  assert.equal((await getBooking("tb_itpaybad00001"))!.status, "pending");
});

test("cancel: the traveller leaves the checkout; the session expires and the booking stays payable", async () => {
  await booking("tb_itpaycancel01");
  await checkout("tb_itpaycancel01", "cs_cancel_1");
  assert.equal(await applyPaymentEvent("stripe", { kind: "expired", eventId: "evt_cancel_1", bookingId: "tb_itpaycancel01", sessionId: "cs_cancel_1" }), "expired");
  assert.equal((await getBooking("tb_itpaycancel01"))!.status, "pending");
});

test("abandoned: when the hold runs out the booking becomes expired and frees the guide", async () => {
  await booking("tb_itpayaband001", "now() - interval '1 minute'");
  await expirePendingBookings();
  const b = (await getBooking("tb_itpayaband001"))!;
  assert.equal(b.status, "expired");
  const ev = await sql`SELECT to_status,actor FROM tour_booking_events WHERE booking_id='tb_itpayaband001'`;
  assert.deepEqual(ev.map((e) => [e.to_status, e.actor]), [["expired", "system"]]);
  // Money that still arrives later is kept and flagged, never lost.
  await checkout("tb_itpayaband001", "cs_late_1");
  assert.equal(await paid("tb_itpayaband001", "cs_late_1", "evt_late_1"), "paid-after-cancel");
  assert.equal((await getBooking("tb_itpayaband001"))!.paid_minor, 6000);
});

test("manual refund: owner records a Kaspi refund; partial stays paid, full becomes refunded", async () => {
  await booking("tb_itpayman00001");
  await recordTransferPayment("tb_itpayman00001", "owner-1", { method: "kaspi", reference: "K1", amountMinor: 6000 });
  assert.equal((await getBooking("tb_itpayman00001"))!.status, "paid");
  await assert.rejects(recordManualRefund("tb_itpayman00001", "owner-1", { method: "kaspi", reference: "", amountMinor: 9000 }), /more than/);
  assert.deepEqual(await recordManualRefund("tb_itpayman00001", "owner-1", { method: "kaspi", reference: "R1", amountMinor: 2000 }), { full: false });
  assert.equal((await getBooking("tb_itpayman00001"))!.status, "paid");
  assert.deepEqual(await recordManualRefund("tb_itpayman00001", "owner-1", { method: "kaspi", reference: "R2", amountMinor: 4000 }), { full: true });
  const b = (await getBooking("tb_itpayman00001"))!;
  assert.equal(b.status, "refunded");
  assert.equal(b.refunded_minor, 6000);
  assert.equal((await sql`SELECT status FROM tour_payments WHERE booking_id='tb_itpayman00001'`)[0].status, "refunded");
  // Card-paid bookings cannot be "refunded by hand" (the provider must do it).
  await assert.rejects(recordManualRefund("tb_itpayok000001", "owner-1", { method: "cash", reference: "", amountMinor: 100 }), /transfer or cash/);
});
