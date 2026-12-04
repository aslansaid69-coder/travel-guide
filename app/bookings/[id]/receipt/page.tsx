import type { Metadata } from "next";
import Link from "next/link";
import { ownBooking } from "@/lib/tours/own-booking";
import { loadTourPlacesLoose } from "@/lib/tours/places";
import { STATUS_LABELS } from "@/lib/tours/status";
import { database } from "@/lib/db";
import { HubFooter, HubHeader } from "@/components/hub/shared";
import { T } from "@/components/hub/language";
import { PrintButton } from "@/components/tours/print-button";
import site from "@/data/site.json";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("ru-KZ", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);
const PROVIDER: Record<string, string> = { stripe: "Card (Stripe)", paypal: "PayPal", manual: "Transfer / cash" };
const date = (v: unknown) => new Date(String(v)).toLocaleString("en-GB", { timeZone: "Asia/Almaty", dateStyle: "medium", timeStyle: "short" });

/** Printable payment summary for the traveller (owner/admin can open it too). */
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await ownBooking(id, `/bookings/${id}/receipt`);
  const [places, payments] = await Promise.all([
    loadTourPlacesLoose(b.place_ids),
    database()`SELECT id,provider,provider_payment_id,amount_minor,currency,status,refunded_minor,receipt_url,livemode,created_at,updated_at
               FROM tour_payments WHERE booking_id=${b.id} AND status IN ('paid','refunded','partially_refunded') ORDER BY created_at`,
  ]);
  const status = STATUS_LABELS[b.status];
  return (
    <>
      <HubHeader />
      <main id="main" className="tour-page receipt-page">
        <p className="eyebrow">{site.name}</p>
        <h1>
          <T ru="Квитанция" kk="Түбіртек">Receipt</T>
        </h1>
        <section className="tour-card">
          <table className="tour-breakdown">
            <tbody>
              <tr>
                <td><T ru="Бронирование" kk="Брондау">Booking</T></td>
                <td>{b.id}</td>
              </tr>
              <tr>
                <td><T ru="Статус" kk="Күйі">Status</T></td>
                <td>{status.en} / {status.ru}</td>
              </tr>
              <tr>
                <td><T ru="Путешественник" kk="Саяхатшы">Traveller</T></td>
                <td>{b.contact.name || b.email}<small>{b.email}</small></td>
              </tr>
              <tr>
                <td><T ru="Даты" kk="Күндер">Dates</T></td>
                <td>{b.start_date}{b.end_date !== b.start_date ? ` → ${b.end_date}` : ""} · {b.days} d · {b.adults + b.children} pax</td>
              </tr>
              <tr>
                <td><T ru="Маршрут" kk="Бағыт">Route</T></td>
                <td>{places.map((p) => p.name).join(" → ") || "—"}</td>
              </tr>
              {b.guide_name && (
                <tr>
                  <td><T ru="Гид" kk="Гид">Guide</T></td>
                  <td>{b.guide_name}</td>
                </tr>
              )}
              <tr>
                <td><T ru="Оценка стоимости тура" kk="Тур бағасы (шамамен)">Tour estimate</T></td>
                <td>{money(b.estimate_min_minor, b.currency)} – {money(b.estimate_max_minor, b.currency)}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="tour-card">
          <h2><T ru="Платежи" kk="Төлемдер">Payments</T></h2>
          {payments.length ? (
            <table className="tour-breakdown">
              <tbody>
                {payments.map((p) => (
                  <tr key={String(p.id)}>
                    <td>
                      {date(p.created_at)} · {PROVIDER[String(p.provider)] ?? String(p.provider)}
                      {!p.livemode && <small>TEST MODE — no real money was charged</small>}
                      <small>Ref: {String(p.provider_payment_id || p.id)}</small>
                      {Number(p.refunded_minor) > 0 && (
                        <small>
                          <T ru="Возвращено" kk="Қайтарылды">Refunded</T>: {money(Number(p.refunded_minor), String(p.currency))}
                        </small>
                      )}
                      {p.receipt_url ? (
                        <small>
                          <a href={String(p.receipt_url)} target="_blank" rel="noreferrer">
                            <T ru="Чек платёжной системы" kk="Төлем жүйесінің чегі">Provider receipt</T> ↗
                          </a>
                        </small>
                      ) : null}
                    </td>
                    <td>{money(Number(p.amount_minor), String(p.currency))}</td>
                  </tr>
                ))}
                <tr className="tour-breakdown-total">
                  <td><T ru="Оплачено (в валюте брони)" kk="Төленді">Paid (booking currency)</T></td>
                  <td>{money(b.paid_minor, b.currency)}</td>
                </tr>
                {b.refunded_minor > 0 && (
                  <tr>
                    <td><T ru="Возвращено" kk="Қайтарылды">Refunded</T></td>
                    <td>− {money(b.refunded_minor, b.currency)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <p className="platform-muted">
              <T ru="Оплат по этому бронированию ещё нет." kk="Бұл брондау бойынша төлем әлі жоқ.">No payments for this booking yet.</T>
            </p>
          )}
          <p className="tour-disclaimer">
            <T
              ru="Это сводка оплат по бронированию. Фискальный чек выдаёт платёжная система или продавец по закону РК."
              kk="Бұл брондау бойынша төлемдер жиынтығы. Фискалдық чекті төлем жүйесі немесе сатушы береді."
            >
              This is a payment summary for your booking. A fiscal receipt, where required by Kazakhstan law, is issued by the payment provider or the seller.
            </T>
          </p>
        </section>
        <div className="platform-actions receipt-actions">
          <PrintButton />
          <Link className="button" href={`/bookings/${b.id}`}>
            <T ru="К бронированию" kk="Брондауға">Back to booking</T>
          </Link>
        </div>
      </main>
      <HubFooter />
    </>
  );
}
