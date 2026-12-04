import type { Metadata } from "next";
import { HubFooter, HubHeader } from "@/components/hub/shared";
import { Events } from "@/components/events";
import { T } from "@/components/hub/language";
import { getEvents } from "@/lib/events";

export const metadata: Metadata = {
  title: "Events in Almaty",
  description: "Upcoming concerts, theatre, stand-up, exhibitions and festivals in Almaty, sorted by date. Updated every day.",
  alternates: { canonical: "/events" },
};
export const revalidate = 900;

export default async function EventsPage() {
  const { events } = await getEvents();
  return (
    <>
      <HubHeader />
      <main id="main" className="hub-page">
        <p className="eyebrow">
          <T ru="АФИША" kk="АФИША">WHAT&apos;S ON</T>
        </p>
        <h1>
          <T ru="События в Алматы" kk="Алматыдағы іс-шаралар">Events in Almaty</T>
        </h1>
        <p className="hub-caption">
          <T ru="Только предстоящие события, по дате. Обновляется каждый день." kk="Тек алдағы іс-шаралар, күні бойынша. Күн сайын жаңарады.">
            Only upcoming events, soonest first. Updated every day.
          </T>
        </p>
        <Events initialEvents={events} />
      </main>
      <HubFooter />
    </>
  );
}
