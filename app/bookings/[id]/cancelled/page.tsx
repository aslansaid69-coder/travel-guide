import type { Metadata } from "next";
import Link from "next/link";
import { ownBooking } from "@/lib/tours/own-booking";
import { HubFooter, HubHeader } from "@/components/hub/shared";
import { T } from "@/components/hub/language";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payment cancelled", robots: { index: false } };

/** Stripe cancel_url: nothing was charged; the booking stays pending until it expires. */
export default async function PaymentCancelled({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await ownBooking(id, `/bookings/${id}/cancelled`);
  return (
    <>
      <HubHeader />
      <main id="main" className="tour-page">
        <p className="eyebrow">BOOKING {b.id.toUpperCase()}</p>
        <h1>
          <T ru="Оплата отменена" kk="Төлем тоқтатылды">Payment cancelled</T>
        </h1>
        <section className="tour-card">
          <p>
            <T ru="С карты ничего не списано. Можно попробовать снова, пока бронь активна." kk="Картадан ақша алынған жоқ. Бронь белсенді кезде қайта төлеуге болады.">
              Nothing was charged. You can try again while the booking is still on hold.
            </T>
          </p>
          <div className="platform-actions">
            <Link className="button button-accent" href={`/bookings/${b.id}`}>
              <T ru="Вернуться к оплате" kk="Төлемге оралу">Back to payment</T>
            </Link>
            <Link className="button" href="/build">
              <T ru="Изменить тур" kk="Турды өзгерту">Change the tour</T>
            </Link>
          </div>
        </section>
      </main>
      <HubFooter />
    </>
  );
}
