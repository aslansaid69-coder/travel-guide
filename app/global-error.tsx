"use client";

/** Last-resort error page (the root layout itself failed), so it brings its own <html> and styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, background: "#faf7f2", color: "#17222b" }}>
        <main style={{ maxWidth: 560, margin: "15vh auto", padding: 16 }}>
          <p style={{ letterSpacing: ".12em", fontSize: 12 }}>ALMATY, WITH LOVE</p>
          <h1>The site is having a problem.</h1>
          <p>Please try again in a minute. Сайт временно недоступен — попробуйте через минуту.</p>
          {error.digest && <p style={{ fontSize: 13, opacity: 0.7 }}>Error code: {error.digest}</p>}
          <button onClick={() => reset()} style={{ padding: "10px 18px", borderRadius: 999, border: "2px solid #17222b", background: "#ff6b35", color: "#fff", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
