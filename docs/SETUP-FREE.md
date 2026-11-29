# Running the site on free services

Everything here is free: no card is needed anywhere except Stripe, and Stripe stays in test mode.

## 1. Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable | Needed? | What it does | Where to get it (free) |
|---|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | yes, already set | Neon Postgres | Neon console → Connect |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | yes, already set | Sign-in by email code | Neon console → Auth |
| `OWNER_EMAILS` | yes, already set | Who is OWNER (`aslansaid69@gmail.com`) | type it |
| `NEXT_PUBLIC_SITE_URL` | yes | `https://almaty-travel-guide.vercel.app` | type it |
| `CRON_SECRET` | yes | Protects scheduled jobs | any long random text |
| `GROQ_API_KEY` | recommended | AI chat answers + "Generate description" | console.groq.com → sign in with Google → API Keys → Create. No card. |
| `GROQ_MODEL` | optional | default `llama-3.3-70b-versatile` | — |
| `BLOB_READ_WRITE_TOKEN` | recommended | Photo uploads (places, reviews, guides) | Vercel → Storage → Create Database → Blob → Connect to project. Vercel adds the variable itself. Hobby plan is free. |
| `STRIPE_SECRET_KEY` | for payments | Card checkout (test mode) | dashboard.stripe.com → turn on **Test mode** → Developers → API keys → Secret key (`sk_test_…`) |
| `STRIPE_WEBHOOK_SECRET` | for payments | Marks bookings paid | Stripe (test mode) → Developers → Webhooks → Add endpoint `https://almaty-travel-guide.vercel.app/api/payments/webhook`, events `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `refund.created`, `refund.updated`, `refund.failed` → copy Signing secret (`whsec_…`) |
| `OPENTRIPMAP_API_KEY` | optional | Third place-search source | opentripmap.io → Get API key (free) |
| `RESEND_API_KEY`, `CONTACT_FROM` | optional | Booking e-mails | resend.com free plan |

Without `GROQ_API_KEY` the chat still works: it answers from the built-in FAQ and real catalog prices.
Without `BLOB_READ_WRITE_TOKEN` upload buttons say so; everything else works.
Without Stripe keys the booking page says online payment is not configured.

After adding or changing a variable: Vercel → Deployments → ⋯ → Redeploy.

## 2. Database migrations on production

Nothing to do by hand. Every production deploy runs `npm run vercel-build`, which applies new files in
`migrations/` before building. If the database can't be reached, the deploy fails and the old version keeps serving.
To check: Neon console → SQL editor → `SELECT name FROM schema_migrations ORDER BY name;` (last should be `012-review-photos.sql`).

Manual run (only if ever needed), from a computer with the repo:

```bash
DATABASE_URL="<production URL>" npm run db:migrate:prod
```

## 3. Checklist for you to test

Tourist (use a second e-mail):
1. Open the site on your phone. The menu, pictures and text fit the screen.
2. Explore → open Charyn: photos with credits, description, map, entry price 865 ₸ with source and date.
3. "Add to my tour" → Build: change people and places; the price changes at once ("≈ from … to …", breakdown, distance, road line on the map).
4. Pick a date → choose a guide → sign in with the e-mail code → Book.
5. Pay with test card `4242 4242 4242 4242`, any future date, any CVC → success page → status becomes Paid within a minute.
6. Try again and press Back on the Stripe page → the "Payment cancelled" page.
7. My trips shows the booking.
8. Chat bubble: ask "Сколько стоит Чарын?" and "How do I pay?".

Owner (aslansaid69@gmail.com):
1. /admin → dashboard and setup checklist.
2. Places → Add place → search "Kaindy" (OpenStreetMap) → Import → Generate description → Publish.
3. Upload a photo on a place (needs Blob).
4. Bookings → the test booking → mark Confirmed → Completed. As the tourist, leave a review with a photo.
5. Reviews → Approve / Hide / Delete.
6. Guides → add a guide with a photo, languages, day rate; mark days in the calendar.
7. Pricing → change price per km or service fee → the builder price changes.
8. Assistant → edit instructions, switch off/on.
9. Users & roles → give someone ADMIN; Action log shows every change.
