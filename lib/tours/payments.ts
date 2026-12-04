import "server-only";
import { randomUUID } from "node:crypto";
import { database } from "@/lib/db";
import { HttpError } from "@/lib/hub/security";
import { notify } from "@/lib/hub/store";
import { siteUrl } from "@/lib/site";
import { paymentProvider, providerById } from "@/lib/payments";
import type { PaymentEvent } from "@/lib/payments/types";
import { canTransition, BOOKING_STATUSES, type BookingStatus } from "./status";
import { getBooking, type BookingRow } from "./service";

/**
 * Atomically moves a booking to `to` if its current status allows it, and logs the change.
 * Returns the previous status, or null when the transition was not allowed / already applied.
 */
export async function transition(
  bookingId: string,
  to: BookingStatus,
  actor: string,
  note = "",
): Promise<BookingStatus | null> {
  const from = BOOKING_STATUSES.filter((s) => canTransition(s, to));
  if (!from.length) return null;
  const rows = await database()`
    WITH prev AS (SELECT id, status FROM tour_bookings WHERE id=${bookingId} AND status = ANY(${from as string[]}::text[]) FOR UPDATE),
    upd AS (
      UPDATE tour_bookings b SET status=${to}, updated_at=now(), version=b.version+1,
        paid_at = CASE WHEN ${to}='paid' THEN now() ELSE b.paid_at END,
        confirmed_at = CASE WHEN ${to}='confirmed' THEN now() ELSE b.confirmed_at END,
        completed_at = CASE WHEN ${to}='completed' THEN now() ELSE b.completed_at END,
        cancelled_at = CASE WHEN ${to}='cancelled' THEN now() ELSE b.cancelled_at END,
        expires_at = CASE WHEN ${to}<>'pending' THEN NULL ELSE b.expires_at END
      FROM prev WHERE b.id = prev.id RETURNING prev.status AS old
    ),
    ev AS (INSERT INTO tour_booking_events(booking_id,from_status,to_status,actor,note) SELECT ${bookingId}, old, ${to}, ${actor}, ${note} FROM upd RETURNING from_status)
    SELECT from_status FROM ev`;
  return (rows[0]?.from_status as BookingStatus | undefined) ?? null;
}

/** Starts (or resumes) online payment of the booking's prepayment. */
export async function startCheckout(booking: BookingRow, user: { id: string; email: string }) {
  if (booking.user_id !== user.id) throw new HttpError(404, "Booking not found.");
  if (booking.status !== "pending") throw new HttpError(409, "This booking no longer needs payment.");
  if (booking.expires_at && new Date(booking.expires_at) < new Date())
    throw new HttpError(409, "This booking hold has expired. Please build the tour again so we can re-check the guide's calendar.");
  const provider = paymentProvider();
  if (!provider.configured())
    throw new HttpError(503, "Online payment is not available yet. Our team will contact you to arrange payment.");
  const sql = database();
  const open = (
    await sql`SELECT id,checkout_url FROM tour_payments WHERE booking_id=${booking.id} AND provider=${provider.id} AND status='created' AND created_at > now() - interval '25 minutes' ORDER BY created_at DESC LIMIT 1`
  )[0];
  if (open?.checkout_url) return { url: String(open.checkout_url) };
  const paymentId = `tp_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const session = await provider.createCheckout({
    bookingId: booking.id,
    amountMinor: booking.amount_due_minor,
    currency: booking.currency,
    title: `Almaty tour · ${booking.start_date}`,
    description: `Prepayment for a ${booking.days}-day tour (${booking.place_ids.length} places, ${booking.adults + booking.children} travellers). The remaining amount is settled after the trip.`,
    customerEmail: booking.email,
    successUrl: `${siteUrl}/bookings/${booking.id}/success`,
    cancelUrl: `${siteUrl}/bookings/${booking.id}/cancelled`,
    idempotencyKey: `checkout:${paymentId}`,
    expiresInMinutes: 30,
  });
  await sql.transaction([
    sql`INSERT INTO tour_payments(id,booking_id,provider,provider_session_id,amount_minor,currency,status,livemode,checkout_url,booking_amount_minor,note)
        VALUES(${paymentId},${booking.id},${provider.id},${session.sessionId},${session.amountMinor ?? booking.amount_due_minor},${session.currency ?? booking.currency},'created',${session.livemode},${session.url},${booking.amount_due_minor},${session.note ?? null})`,
    // Keep holding the guide until the provider's checkout session (30 min) has expired.
    sql`UPDATE tour_bookings SET expires_at=GREATEST(expires_at, now()+interval '35 minutes') WHERE id=${booking.id} AND status='pending'`,
  ]);
  return { url: session.url };
}

/**
 * Applies a verified provider event exactly once (payment_events primary key).
 * Amount and currency must match what we asked for; anything else is left for staff review.
 */
export async function applyPaymentEvent(provider: string, e: PaymentEvent) {
  const outcome = await applyPaymentEventOnce(provider, e);
  if (e.kind !== "ignored" && outcome !== "duplicate")
    await database()`UPDATE payment_events SET outcome=${outcome}, amount_minor=${"amountMinor" in e ? e.amountMinor : null}, currency=${"currency" in e ? e.currency : null} WHERE provider=${provider} AND event_id=${e.eventId}`.catch(() => {});
  return outcome;
}

async function applyPaymentEventOnce(provider: string, e: PaymentEvent) {
  if (e.kind === "ignored") return "ignored";
  const sql = database();
  const first = await sql`INSERT INTO payment_events(provider,event_id,type,booking_id) VALUES(${provider},${e.eventId},${e.kind},${e.bookingId}) ON CONFLICT DO NOTHING RETURNING event_id`;
  if (!first.length) return "duplicate";
  try {
    if (e.kind === "paid") {
      const payment = (
        await sql`SELECT id,amount_minor,currency,status,booking_amount_minor FROM tour_payments WHERE provider=${provider} AND provider_session_id=${e.sessionId} AND booking_id=${e.bookingId}`
      )[0];
      if (!payment) return "unknown-session";
      if (Number(payment.amount_minor) !== e.amountMinor || String(payment.currency) !== e.currency) {
        await sql`UPDATE tour_payments SET status='failed',updated_at=now() WHERE id=${payment.id}`;
        await transitionNote(e.bookingId, "Payment amount/currency mismatch — staff review required.");
        return "mismatch";
      }
      await sql`UPDATE tour_payments SET status='paid',provider_payment_id=${e.paymentId},receipt_url=${e.receiptUrl || null},livemode=${e.livemode},updated_at=now() WHERE id=${payment.id} AND status='created'`;
      // paid_minor is in the booking currency; a converted charge (PayPal) counts as the booking amount.
      const credited = String(payment.currency) === e.currency && payment.booking_amount_minor == null ? e.amountMinor : Number(payment.booking_amount_minor ?? e.amountMinor);
      await sql`UPDATE tour_bookings SET paid_minor=paid_minor+${credited} WHERE id=${e.bookingId}`;
      const prev = await transition(e.bookingId, "paid", `webhook:${provider}`, `Payment ${e.paymentId}`);
      const b = await getBooking(e.bookingId);
      if (!prev && b && (b.status === "cancelled" || b.status === "expired")) {
        // Money arrived for a booking that had already expired/cancelled: never lose it silently.
        await transitionNote(b.id, `Payment ${e.paymentId} received after cancellation — refund or reinstate.`);
        if (process.env.ALERT_TO)
          await notify(`tour-paid-cancelled:${b.id}:${e.paymentId}`, process.env.ALERT_TO, "Payment received for a cancelled booking", `Booking ${b.id} was ${b.status} before this payment arrived. Refund it or contact the traveller.\n${siteUrl}/admin/bookings/${b.id}`).catch(() => {});
        return "paid-after-cancel";
      }
      if (b) {
        await notify(
          `tour-paid:${b.id}`,
          b.email,
          "Your Almaty tour payment was received",
          `Thank you! We received your prepayment for the tour starting ${b.start_date}. Your guide will confirm shortly.\nBooking: ${siteUrl}/bookings/${b.id}\nReceipt: ${siteUrl}/bookings/${b.id}/receipt`,
        ).catch(() => {});
        if (process.env.ALERT_TO)
          await notify(`tour-paid-owner:${b.id}`, process.env.ALERT_TO, "New paid tour booking", `${b.id} · ${b.start_date}\n${siteUrl}/admin/bookings/${b.id}`).catch(() => {});
        await notifyGuide(b).catch(() => {});
      }
      return prev ? "paid" : "already-paid";
    }
    if (e.kind === "failed" || e.kind === "expired") {
      await sql`UPDATE tour_payments SET status=${e.kind},updated_at=now() WHERE provider=${provider} AND provider_session_id=${e.sessionId} AND status='created'`;
      return e.kind;
    }
    if (e.kind === "refunded") {
      await sql`UPDATE tour_payments SET refunded_minor=LEAST(amount_minor, refunded_minor+${e.amountMinor}), status=CASE WHEN refunded_minor+${e.amountMinor} >= amount_minor THEN 'refunded' ELSE 'partially_refunded' END, updated_at=now() WHERE provider=${provider} AND provider_payment_id=${e.paymentId}`;
      await sql`UPDATE tour_bookings SET refunded_minor=LEAST(paid_minor, refunded_minor+${e.bookingAmountMinor ?? e.amountMinor}) WHERE id=${e.bookingId}`;
      const b = await getBooking(e.bookingId);
      if (b && b.refunded_minor >= b.paid_minor && b.paid_minor > 0)
        await transition(e.bookingId, "refunded", `webhook:${provider}`, `Refund ${e.refundId}`);
      return "refunded";
    }
  } catch (error) {
    // Let the provider retry: forget the event so the retry is processed.
    await sql`DELETE FROM payment_events WHERE provider=${provider} AND event_id=${e.eventId}`;
    throw error;
  }
  return "ignored";
}

async function transitionNote(bookingId: string, note: string) {
  await database()`INSERT INTO tour_booking_events(booking_id,from_status,to_status,actor,note) SELECT id,status,status,'system',${note} FROM tour_bookings WHERE id=${bookingId}`;
}

/** Staff refund of what was paid (minus already refunded). The webhook finalises the status. */
export const TRANSFER_METHODS = ["kaspi", "bank-transfer", "cash"] as const;
export type TransferMethod = (typeof TRANSFER_METHODS)[number];

/**
 * Owner confirms money that ALREADY arrived by Kaspi/bank transfer or cash (free, no payment API).
 * Nothing is charged here. One transaction: booking → paid, payment row (for reports), timeline event.
 * The UPDATE only matches a pending booking, so a retry or a race records nothing twice.
 */
export async function recordTransferPayment(
  bookingId: string,
  actorId: string,
  input: { method: TransferMethod; reference: string; amountMinor: number },
) {
  const sql = database();
  const id = `tp_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const note = `Transfer received (${input.method}${input.reference ? `, ref ${input.reference}` : ""}): ${input.amountMinor / 100}`;
  const [upd] = await sql.transaction([
    sql`UPDATE tour_bookings SET status='paid', paid_at=now(), updated_at=now(), version=version+1, expires_at=NULL, paid_minor=paid_minor+${input.amountMinor}
        WHERE id=${bookingId} AND status='pending' RETURNING id`,
    sql`INSERT INTO tour_payments(id,booking_id,provider,provider_payment_id,amount_minor,currency,status,livemode)
        SELECT ${id}, b.id, 'manual', ${`${input.method}:${input.reference || "-"}`}, ${input.amountMinor}, b.currency, 'paid', true
        FROM tour_bookings b WHERE b.id=${bookingId} AND b.status='paid' AND NOT EXISTS (SELECT 1 FROM tour_payments p WHERE p.booking_id=b.id AND p.status='paid')`,
    sql`INSERT INTO tour_booking_events(booking_id,from_status,to_status,actor,note)
        SELECT ${bookingId}, 'pending', 'paid', ${actorId}, ${note}
        WHERE EXISTS (SELECT 1 FROM tour_bookings WHERE id=${bookingId} AND status='paid' AND paid_at > now() - interval '1 minute')`,
  ]);
  if (!upd.length) throw new HttpError(409, "Only a booking that is awaiting payment can be marked as paid.");
  const b = await getBooking(bookingId);
  if (b) {
    await notify(
      `tour-paid:${b.id}`,
      b.email,
      "Your Almaty tour payment was received",
      `Thank you! We received your prepayment for the tour starting ${b.start_date}. We will confirm your guide shortly.\nBooking: ${siteUrl}/bookings/${b.id}\nReceipt: ${siteUrl}/bookings/${b.id}/receipt`,
    ).catch(() => {});
    await notifyGuide(b).catch(() => {});
  }
}

/**
 * Owner records a refund that was ALREADY sent outside the system (Kaspi / bank transfer / cash)
 * for a booking paid that way. Nothing is sent to any provider. Atomic; the amount can never
 * exceed what is left to refund. A full refund moves the booking to "refunded".
 */
export async function recordManualRefund(
  bookingId: string,
  actorId: string,
  input: { method: TransferMethod; reference: string; amountMinor: number },
) {
  const sql = database();
  const manual = (
    await sql`SELECT id FROM tour_payments WHERE booking_id=${bookingId} AND provider='manual' AND status IN ('paid','partially_refunded') ORDER BY created_at DESC LIMIT 1`
  )[0];
  if (!manual) throw new HttpError(409, "Only bookings paid by transfer or cash can be marked refunded by hand. Card/PayPal refunds go through the provider.");
  const note = `Refund sent by ${input.method}${input.reference ? ` (ref ${input.reference})` : ""}: ${input.amountMinor / 100}`;
  // One statement: the payment row and the timeline change only if the booking update matched.
  const upd = await sql`
    WITH bk AS (
      UPDATE tour_bookings SET refunded_minor=refunded_minor+${input.amountMinor}, updated_at=now()
      WHERE id=${bookingId} AND paid_minor-refunded_minor >= ${input.amountMinor}
      RETURNING id, status, paid_minor, refunded_minor),
    pay AS (
      UPDATE tour_payments SET refunded_minor=LEAST(amount_minor, refunded_minor+${input.amountMinor}),
        status=CASE WHEN refunded_minor+${input.amountMinor} >= amount_minor THEN 'refunded' ELSE 'partially_refunded' END, updated_at=now()
      WHERE id=${String(manual.id)} AND EXISTS (SELECT 1 FROM bk)
      RETURNING id),
    ev AS (
      INSERT INTO tour_booking_events(booking_id,from_status,to_status,actor,note)
      SELECT id,status,status,${actorId},${note} FROM bk
      RETURNING id)
    SELECT paid_minor, refunded_minor FROM bk`;
  if (!upd.length) throw new HttpError(400, "That is more than what is left to refund.");
  const full = Number(upd[0].refunded_minor) >= Number(upd[0].paid_minor);
  if (full) await transition(bookingId, "refunded", actorId, "Fully refunded (recorded by staff)");
  return { full };
}

export async function refundBooking(bookingId: string, amountMinor: number, reason: string, actor: string) {
  const sql = database();
  const b = await getBooking(bookingId);
  if (!b) throw new HttpError(404, "Booking not found.");
  const refundable = b.paid_minor - b.refunded_minor;
  if (refundable <= 0) throw new HttpError(409, "Nothing left to refund.");
  if (amountMinor <= 0 || amountMinor > refundable) throw new HttpError(400, `Refund must be between 1 and ${refundable / 100}.`);
  const payment = (
    await sql`SELECT provider_payment_id,provider,amount_minor,currency,booking_amount_minor FROM tour_payments WHERE booking_id=${bookingId} AND status IN ('paid','partially_refunded') ORDER BY created_at DESC LIMIT 1`
  )[0];
  if (payment?.provider === "manual")
    throw new HttpError(409, "This was paid by transfer/cash: send the refund the same way, then note it in the booking conversation.");
  if (!payment?.provider_payment_id) throw new HttpError(409, "No card payment to refund. Record cash refunds outside the system.");
  const provider = providerById(String(payment.provider)) ?? paymentProvider();
  // A converted charge (PayPal in USD for a tenge booking) is refunded proportionally in the charge currency.
  const converted = payment.booking_amount_minor != null && String(payment.currency) !== b.currency;
  const chargeAmount = converted
    ? Math.min(Number(payment.amount_minor), Math.round((amountMinor * Number(payment.amount_minor)) / Number(payment.booking_amount_minor)))
    : amountMinor;
  const result = await provider.refund(String(payment.provider_payment_id), chargeAmount, bookingId, reason);
  await transitionNote(
    bookingId,
    `Refund ${result.refundId} requested by ${actor} (${amountMinor / 100}${converted ? ` = ${chargeAmount / 100} ${payment.currency}` : ""}): ${reason}`,
  );
  // PayPal has no webhook requirement here: a completed refund is applied right away (idempotent by refund id).
  if (provider.id === "paypal" && result.status === "completed")
    await applyPaymentEvent("paypal", {
      kind: "refunded",
      eventId: `refund:${result.refundId}`,
      bookingId,
      paymentId: String(payment.provider_payment_id),
      amountMinor: chargeAmount,
      bookingAmountMinor: amountMinor,
      refundId: result.refundId,
    });
  return result;
}

/** Tells the chosen guide about a newly paid tour (email from the guide profile). */
async function notifyGuide(b: BookingRow) {
  if (!b.guide_id) return;
  const g = (await database()`SELECT data->>'email' AS email, data->>'name' AS name FROM guides WHERE id=${b.guide_id}`)[0];
  if (!g?.email) return;
  await notify(
    `tour-paid-guide:${b.id}`,
    String(g.email),
    `New tour on ${b.start_date}`,
    `Hello ${String(g.name || "")}, a traveller booked a ${b.days}-day tour with you starting ${b.start_date} (${b.adults + b.children} travellers). The team will confirm the details with you.\n${siteUrl}/guide`,
  );
}

const STATUS_MAIL: Partial<Record<BookingStatus, { subject: string; body: (b: BookingRow) => string }>> = {
  confirmed: {
    subject: "Your Almaty tour is confirmed",
    body: (b) => `Great news! Your tour on ${b.start_date} is confirmed${b.guide_name ? ` with ${b.guide_name}` : ""}. Your guide will contact you before the trip.`,
  },
  completed: {
    subject: "Thank you for travelling with us",
    body: () => "We hope you loved Almaty! You can now leave a verified review for each place you visited — it helps other travellers a lot.",
  },
  cancelled: {
    subject: "Your Almaty tour was cancelled",
    body: (b) => `Your booking for ${b.start_date} was cancelled.${b.paid_minor > 0 ? " Any refund follows our cancellation terms; we will contact you." : ""}`,
  },
};

/** Emails the traveller when staff move their booking forward (best effort, idempotent per status). */
export async function notifyTraveller(bookingId: string, status: BookingStatus) {
  const mail = STATUS_MAIL[status];
  const b = await getBooking(bookingId);
  if (!mail || !b) return;
  await notify(`tour-${status}:${b.id}`, b.email, mail.subject, `${mail.body(b)}\n${siteUrl}/bookings/${b.id}`);
}

/**
 * Marks unpaid bookings 'expired' when their hold ran out and that have no checkout still open,
 * so dashboards stay accurate and guides are released. Runs from the 15-minute job.
 */
export async function expirePendingBookings() {
  const rows = await database()`
    WITH gone AS (
      UPDATE tour_bookings b SET status='expired', cancelled_at=now(), updated_at=now(), version=b.version+1, expires_at=NULL
      WHERE b.status='pending' AND b.expires_at < now()
        AND NOT EXISTS (SELECT 1 FROM tour_payments p WHERE p.booking_id=b.id AND p.status='created' AND p.created_at > now() - interval '40 minutes')
      RETURNING b.id)
    INSERT INTO tour_booking_events(booking_id,from_status,to_status,actor,note)
    SELECT id,'pending','expired','system','Hold expired without payment' FROM gone RETURNING booking_id`;
  return rows.length;
}
