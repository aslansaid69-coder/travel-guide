import type { Metadata } from "next";
import Link from "next/link";
import { HubFooter, HubHeader } from "@/components/hub/shared";
import { Contact } from "@/components/contact";
import { T } from "@/components/hub/language";
import site from "@/data/site.json";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Questions about a tour, a booking or a payment? Write to the Almaty, with love team.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <>
      <HubHeader />
      <main id="main" className="hub-page hub-prose">
        <p className="eyebrow">
          <T ru="СВЯЗАТЬСЯ С НАМИ" kk="БІЗБЕН БАЙЛАНЫС">CONTACT US</T>
        </p>
        <h1>
          <T ru="Напишите нам" kk="Бізге жазыңыз">Write to us</T>
        </h1>
        <p>
          <T ru="Вопросы о туре, бронировании или оплате — ответим обычно в течение дня." kk="Тур, брондау не төлем туралы сұрақтар — әдетте бір күн ішінде жауап береміз.">
            Questions about a tour, a booking or a payment — we usually reply within a day.
          </T>{" "}
          Email: <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </p>
        <ul>
          <li>
            <T ru="Уже забронировали? Пишите в переписке на странице брони — так быстрее." kk="Брондадыңыз ба? Брондау бетіндегі чатқа жазыңыз — тезірек.">
              Already booked? Write in the conversation on your booking page — it is the fastest way.
            </T>{" "}
            <Link href="/account">
              <T ru="Мои поездки" kk="Менің сапарларым">My trips</T>
            </Link>
          </li>
          <li>
            <T ru="Хотите индивидуальный маршрут?" kk="Жеке маршрут керек пе?">Want a custom route?</T>{" "}
            <Link href="/plan">
              <T ru="Индивидуальный запрос" kk="Жеке сұраныс">Custom trip request</T>
            </Link>
          </li>
        </ul>
        <Contact />
      </main>
      <HubFooter />
    </>
  );
}
