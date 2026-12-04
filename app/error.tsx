"use client";
import Link from "next/link";
import { useEffect } from "react";

/** Friendly page for unexpected server/render errors. The digest helps match Vercel logs. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="shell credits-page" role="alert">
      <p className="eyebrow">SOMETHING WENT WRONG · ЧТО-ТО ПОШЛО НЕ ТАК</p>
      <h1>We could not load this page.</h1>
      <p>Please try again in a moment. Не удалось загрузить страницу — попробуйте ещё раз.</p>
      {error.digest && <p className="hub-caption">Error code: {error.digest}</p>}
      <p style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <button className="button button-accent" onClick={() => reset()}>
          Try again
        </button>
        <Link className="button" href="/">
          Home
        </Link>
      </p>
    </main>
  );
}
