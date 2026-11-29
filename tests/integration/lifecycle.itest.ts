import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../../lib/db";
import { applyPaymentEvent, expirePendingBookings } from "../../lib/tours/payments";
import { getBooking } from "../../lib/tours/service";

const sql = database();
const est = JSON.stringify({ lines: [], unpricedPlaces: [], days: 1, distanceKm: 1, driveMinutes: 1, visitMinutes: 1 });
async function booking(id: string, expiresSql: string) {
  await sql`DELETE FROM tour_payments WHERE booking_id=${id}`;
  await sql`DELETE FROM tour_bookings WHERE id=${id}`;
  await sql.query(
    `INSERT INTO tour_bookings(id,user_id,email,place_ids,adults,start_date,end_date,days,estimate,estimate_min_minor,estimate_max_minor,amount_due_minor,status,expires_at)
     VALUES($1,'it-life','t@example.com','["kok-tobe"]',1,current_date+30,current_date+30,1,$2::jsonb,100,200,60,'pending',${expiresSql})`,
    [id, est],
  );
}

test("expired unpaid holds are cancelled, but not while a checkout is still open", async () => {
  await booking("tb_itexpired0001", "now() - interval '1 minute'");
  await booking("tb_itopenpay00001", "now() - interval '1 minute'");
  await booking("tb_itfresh000001", "now() + interval '20 minutes'");
  await sql`INSERT INTO tour_payments(id,booking_id,provider,provider_session_id,amount_minor,currency) VALUES('it-open-pay','tb_itopenpay00001','stripe','cs_it_open',60,'KZT')`;
  await expirePendingBookings();
  assert.equal((await getBooking("tb_itexpired0001"))!.status, "cancelled");
  assert.equal((await getBooking("tb_itopenpay00001"))!.status, "pending", "checkout still open");
  assert.equal((await getBooking("tb_itfresh000001"))!.status, "pending");
  const ev = await sql`SELECT note FROM tour_booking_events WHERE booking_id='tb_itexpired0001' AND to_status='cancelled'`;
  assert.match(String(ev[0].note), /expired/);
});

test("a payment that lands after cancellation is recorded and flagged, never lost", async () => {
  await sql`INSERT INTO tour_payments(id,booking_id,provider,provider_session_id,amount_minor,currency) VALUES('it-late-pay','tb_itexpired0001','stripe','cs_it_late',60,'KZT') ON CONFLICT DO NOTHING`;
  await sql`DELETE FROM payment_events WHERE event_id='it-late-ev'`;
  const r = await applyPaymentEvent("stripe", { kind: "paid", eventId: "it-late-ev", bookingId: "tb_itexpired0001", sessionId: "cs_it_late", paymentId: "pi_late", amountMinor: 60, currency: "KZT", livemode: false });
  assert.equal(r, "paid-after-cancel");
  const b = (await getBooking("tb_itexpired0001"))!;
  assert.equal(b.status, "cancelled");
  assert.equal(b.paid_minor, 60, "the money is on record for a refund");
  const notes = await sql`SELECT note FROM tour_booking_events WHERE booking_id='tb_itexpired0001' ORDER BY id DESC LIMIT 1`;
  assert.match(String(notes[0].note), /after cancellation/);
});
