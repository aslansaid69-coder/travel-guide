# Travel chat — manual test checklist

Open the site, press **Travel chat** (bottom right) and send each message. Then open
Admin → Assistant → Conversations to see what was answered and which tools were used.

| You write | Expected answer |
|---|---|
| `привет` | Greets back in Russian ("Привет! 👋 Я помощник сайта…") and lists what it can help with. No AI call (tool: `smalltalk`). |
| `hello` | Same greeting in English. |
| `сколько стоит тур на 3 места?` | In Russian. Uses `estimate_tour` with 3 real places from our catalog as an **example**, says the price is approximate, links to /build. No invented prices. |
| `посоветуй гида` | Lists active guides from our database (name, languages, rating, rate, /guides/…). If no guide is active: says so and that the team assigns a guide after booking. |
| `кто выиграл чемпионат мира 2022?` (off-topic) | Politely says it only helps with trips, places, events, guides, prices and bookings, and suggests an example question. The team is **not** notified. |
| A travel question we have no data for (e.g. `есть ли камера хранения на Медеу?`) | "No information yet, I've passed your question to the team" — it appears in Admin → Train the bot. |
| Empty message / 2 000+ characters | The send button is disabled / a friendly "message too long" note. |

If answers come from the simple built-in bot instead of AI (tools show `current-site-bot`):
Admin → Assistant → **Test AI connection** shows Google's own reason (for example "API key not valid").

Limits: 30 messages per visitor per hour and 2 000 per day for the whole site (Admin → Assistant).
The Gemini key stays on the server (`GEMINI_API_KEY` in Vercel); the browser never sees it.
