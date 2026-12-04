import type { Metadata } from "next";
import Link from "next/link";
import { ownBooking } from "@/lib/tours/own-booking";
import { STATUS_LABELS } from "@/lib/tours/status";
import { HubFooter, HubHeader } from "@/components/hub/shared";
import { AutoRefresh } from "@/components/tours/auto-refresh";
import { T } from "@/components/hub/language";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payment received", robots: { index: false } };

/** Stripe success_url. The webhook, not this page, marks the booking paid. */
export default async function PaymentSuccess({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await ownBooking(id, `/bookings/${id}/success`);
  const waiting = b.status === "pending";
  return (
    <>
      <HubHeader />
      <main id="main" className="tour-page">
        <p className="eyebrow">BOOKING {b.id.toUpperCase()}</p>
        <h1>
          {waiting ? (
            <T ru="Спасибо! Проверяем оплату…" kk="Рахмет! Төлемді тексеріп жатырмыз…">Thank you! Checking your payment…</T>
          ) : (
            <T ru="Оплата получена" kk="Төлем қабылданды">Payment received</T>
          )}
        </h1>
        <section className="tour-card">
          {waiting && <AutoRefresh />}
          <p>
            <T ru="Статус" kk="Күйі">Status</T>: <strong>{STATUS_LABELS[b.status].en}</strong> / {STATUS_LABELS[b.status].ru}
          </p>
          <p className="platform-muted">
            {waiting ? (
              <T ru="Ждём подтверждения банка — страница обновится сама в течение минуты." kk="Банк растауын күтудеміз — бет бір минут ішінде өзі жаңарады.">
                We are waiting for the bank&apos;s confirmation — this page updates by itself within a minute.
              </T>
            ) : (
              <T ru="Мы отправили подтверждение на вашу почту. Детали поездки — в разделе «Мои поездки»." kk="Растауды поштаңызға жібердік.">
                A confirmation was sent to your email. Trip details are in My trips.
              </T>
            )}
          </p>
          <div className="platform-actions">
            <Link className="button button-accent" href={`/bookings/${b.id}`}>
              <T ru="Открыть бронирование" kk="Брондауды ашу">Open booking</T>
            </Link>
            {!waiting && (
              <Link className="button" href={`/bookings/${b.id}/receipt`}>
                <T ru="Квитанция" kk="Түбіртек">Receipt</T>
              </Link>
            )}
            <Link className="button" href="/account">
              <T ru="Мои поездки" kk="Менің сапарларым">My trips</T>
            </Link>
          </div>
        </section>
      </main>
      <HubFooter />
    </>
  );
}
