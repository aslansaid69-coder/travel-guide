# Running the site on free services

The default weather, public event refresh, maps and FAQ require no paid API or card. Hosting/database/upload/AI free tiers have quotas and usage restrictions; no paid plan is activated by the application. Stripe test mode does not move real money.

## Automatic weather and events (30 November repair)

- Weather now uses **MET Norway Locationforecast**, free under CC BY 4.0: no API key. Hourly cloud jobs persist the seven-day forecast and clothing advice. Requests identify the site, cache the response until the next run, and retain last-good data on failure. Missing rain probabilities/gusts/UV stay unavailable. Sunrise/sunset are calculated with SunCalc; today's range covers the remaining forecast hours.
- Events now include a daily, bounded public factual index from **Sxodim**: up to ten public event pages, JSON-LD Event dates and source links, no copied prose/posters/prices. Robots rules and HTTP denials are respected; no authentication or block is bypassed. Original descriptions/local licensed images are used. Cyrillic names are transliterated for the English interface; original titles remain in Russian. This is not a claim of a syndication partnership or permission to copy their content. Owner-authorized JSON/RSS feeds still use `data/event-sources.json`.
- The homepage shows upcoming/ongoing events. Date-only listings expire at midnight in **Asia/Almaty**. Explicit timed listings expire at their end (or start when no end exists). A failed daily refresh never brings old events back into the upcoming view.
- Cloud scheduling is independent of the owner's computer. Daily target: **05:00 Asia/Almaty**; weather hourly; camera/operations checks every 15 minutes. GitHub may delay a scheduled run. Last-check times and failures are recorded in `/admin/updates`.
- ipcam.kz currently fails public DNS resolution. The site shows its camera locations as unavailable, retries monitoring and never labels an offline feed live. Owner-hidden/blocked feeds remain private.

Sources: [MET terms](https://api.met.no/doc/TermsOfService), [MET data licence](https://api.met.no/doc/License), [Sxodim public calendar](https://sxodim.com/almaty).

## 1. Environment variables (Vercel → Project → Settings → Environment Variables)

| Variable                                        | Needed?          | What it does                             | Where to get it (free)                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ---------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED`         | yes, already set | Neon Postgres                            | Neon console → Connect                                                                                                                                                                                                                                                                                                                                               |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | yes, already set | Sign-in by email code                    | Neon console → Auth                                                                                                                                                                                                                                                                                                                                                  |
| `OWNER_EMAILS`                                  | yes, already set | Who is OWNER (`aslansaid69@gmail.com`)   | type it                                                                                                                                                                                                                                                                                                                                                              |
| `NEXT_PUBLIC_SITE_URL`                          | yes              | `https://almaty-travel-guide.vercel.app` | type it                                                                                                                                                                                                                                                                                                                                                              |
| `CRON_SECRET`                                   | yes              | Protects scheduled jobs                  | any long random text                                                                                                                                                                                                                                                                                                                                                 |
| `GROQ_API_KEY`                                  | recommended      | AI chat answers + "Generate description" | console.groq.com → sign in with Google → API Keys → Create. No card.                                                                                                                                                                                                                                                                                                 |
| `GEMINI_API_KEY` (or `GOOGLE_API_KEY`)          | alternative AI   | Free Google Gemini for the chat + "Generate description"; backup when Groq is busy | aistudio.google.com → sign in → Get API key → Create. No card. Free-tier prompts may be used by Google to improve its products. |
| `GROQ_MODEL`                                    | optional         | default `llama-3.3-70b-versatile`        | —                                                                                                                                                                                                                                                                                                                                                                    |
| `BLOB_READ_WRITE_TOKEN`                         | recommended      | Photo uploads (places, reviews, guides)  | Vercel → Storage → Create Database → Blob → Connect to project. Vercel adds the variable itself. Hobby plan is free.                                                                                                                                                                                                                                                 |
| `STRIPE_SECRET_KEY`                             | for payments     | Card checkout (test mode)                | dashboard.stripe.com → turn on **Test mode** → Developers → API keys → Secret key (`sk_test_…`)                                                                                                                                                                                                                                                                      |
| `STRIPE_WEBHOOK_SECRET`                         | for payments     | Marks bookings paid                      | Stripe (test mode) → Developers → Webhooks → Add endpoint `https://almaty-travel-guide.vercel.app/api/payments/webhook`, events `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `refund.created`, `refund.updated`, `refund.failed` → copy Signing secret (`whsec_…`) |
| `OPENTRIPMAP_API_KEY`                           | optional         | Third place-search source                | opentripmap.io → Get API key (free)                                                                                                                                                                                                                                                                                                                                  |
| `RESEND_API_KEY`, `CONTACT_FROM`                | optional         | Booking e-mails                          | resend.com free plan                                                                                                                                                                                                                                                                                                                                                 |

Without `GROQ_API_KEY` / `GEMINI_API_KEY` the chat still works: it answers from the built-in FAQ and real catalog prices.
Without `BLOB_READ_WRITE_TOKEN` upload buttons say so; everything else works.
Without Stripe keys the booking page says online payment is not configured.

After adding or changing a variable: Vercel → Deployments → ⋯ → Redeploy.

## Payments without any payment API (free, works today)

1. Admin → Payments → **Offline payment instructions**: paste your Kaspi number / bank details (IBAN, recipient).
2. A traveller builds a tour and books it (a guide is optional; the team assigns one). The booking page shows the
   prepayment amount, your details and a reference (the booking number). The booking is held for 3 days.
3. When the money arrives, open Admin → Bookings → the booking → **Mark as paid** (owner only; method, amount, reference).
   The booking turns Paid, the traveller gets an email, and the payment appears in Admin → Payments.

## PayPal checkout (no monthly fee, sandbox free)

1. Go to developer.paypal.com, log in with your PayPal **Business** account → Apps & Credentials → *Sandbox* →
   Create App. Copy the **Client ID** and **Secret**.
2. Vercel → Project → Settings → Environment Variables: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`
   (leave `PAYPAL_ENV` empty = sandbox). Redeploy.
3. The booking page now shows a yellow **Pay with PayPal or card** button (and still your Kaspi details if you saved them).
   PayPal has no tenge: the prepayment is converted to USD (or `PAYPAL_CURRENCY`) at the official National Bank of
   Kazakhstan rate and the buyer sees the amount before paying. When they come back, the site captures the payment and the
   booking turns **Paid** automatically. Refunds from Admin → Bookings go back through PayPal.
4. Test with a sandbox *buyer* account (developer.paypal.com → Sandbox accounts). No real money moves.
5. Real money: create a *Live* app, put its keys in Vercel and set `PAYPAL_ENV=live` and `PAYMENTS_LIVE=true`.
6. Optional backup: developer.paypal.com → your app → Webhooks → add
   `https://<your site>/api/payments/paypal/webhook` with *Checkout order approved* and *Payment capture completed*.
   It confirms payments of buyers who close the tab before returning to the site.

Costs: no setup or monthly fee, but PayPal keeps a percentage of every payment you receive (see PayPal's fee page for
Kazakhstan). Check first that your Kazakhstan PayPal account can **receive** and withdraw money — for many years
Kazakhstan accounts could only send. If it can't, keep the free Kaspi/bank transfer flow above.

Card checkout via Stripe (optional): Stripe does not accept businesses registered in Kazakhstan, so live card payments need a
foreign company or a local acquirer (Kaspi Pay / bank e-commerce), which charge per payment. Stripe **test mode**
(free) only demonstrates the flow; no real money moves.

## 2. Database migrations on production

Nothing to do by hand. Every production deploy runs `npm run vercel-build`, which applies new files in
`migrations/` before building. If the database can't be reached, the deploy fails and the old version keeps serving.
To check: Neon console → SQL editor → `SELECT name FROM schema_migrations ORDER BY name;` (last should be `016-offline-payment-details.sql`).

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

For the no-key bot and manager-assisted payment workflow, see [OWNER-WORKFLOW.md](OWNER-WORKFLOW.md).
