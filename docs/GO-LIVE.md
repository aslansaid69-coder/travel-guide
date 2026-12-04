# Going live — checklist (Dec 2026)

Everything below is free. Set variables in **Vercel → almaty-travel-guide → Settings → Environment Variables**. Use the **Production** environment, and **Preview** too where noted. After changing a variable, redeploy: Deployments → ⋯ → Redeploy.

## 1. Environment variables

### Already set in Production (keep)
| Variable | What it is | Where it comes from |
|---|---|---|
| `DATABASE_URL` | Neon Postgres connection (pooled) | Neon → project → Connect |
| `NEON_AUTH_BASE_URL` | Sign-in service URL | Neon → Auth → Configuration |
| `NEON_AUTH_COOKIE_SECRET` | Signs sign-in cookies | Random: `openssl rand -hex 32` |
| `OWNER_EMAILS` | Who is the owner (comma-separated) | Your email |
| `NEXT_PUBLIC_SITE_URL` | Public address of the site | `https://almaty-travel-guide.vercel.app` (or your own domain) |
| `CRON_SECRET` | Protects the nightly events job | Random: `openssl rand -hex 32` |
| `ALERT_TO` | Where owner alerts go | Your email |
| `WEATHER_MODE` | Weather source mode | `evaluation` (free MET Norway) |
| `GEMINI_API_KEY` | AI chat (Gemini) | **Currently invalid — replace** (see below) |

### Needed to switch features on
| Variable | Turns on | How to get it (free) |
|---|---|---|
| `GEMINI_API_KEY` | Smart AI answers in the chat (now the built-in bot answers) | aistudio.google.com → **Get API key** → Create. Copy the whole key (starts with `AIza`). Set it in Production **and** Preview. |
| `GROQ_API_KEY` (optional) | Second free AI, used when Gemini is busy | console.groq.com → API Keys → Create |
| `RESEND_API_KEY` | Emails: booking/payment confirmations, contact form, alerts | resend.com → sign up → API Keys. To send to anyone you must verify a domain. Without one, Resend only delivers to your own address. |
| `CONTACT_FROM`, `ALERT_FROM` | Sender address for those emails | An address on the domain you verified in Resend, e.g. `Almaty <hello@yourdomain.kz>` |
| `CONTACT_TO` | Where the contact form goes | Your email |
| `BLOB_READ_WRITE_TOKEN` | Photo uploads in the admin (places, events, reviews) | Vercel → Storage → Create → **Blob** → Connect to project (adds the variable automatically) |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | PayPal button on bookings | developer.paypal.com → Apps & Credentials → Create app. Sandbox first, then Live. |
| `PAYPAL_ENV` + `PAYMENTS_LIVE` | Real PayPal money | `PAYPAL_ENV=live` **and** `PAYMENTS_LIVE=true` together, only after a sandbox test |
| `OPENTRIPMAP_API_KEY` (optional) | Extra place search source in the admin | opentripmap.io → Get API key |
| `DATABASE_URL_UNPOOLED` (optional) | Direct DB URL for migrations | Neon → Connect → turn off "Connection pooling". Without it the builder strips `-pooler` itself. |

Not needed: `STRIPE_*` (Stripe does not accept Kazakhstan businesses), any Google Maps/Places key, and the WhatsApp/Twilio/Telegram variables (optional extras).

## 2. What you need to do to go live

1. **Gemini key**: create a new key (above), paste it into `GEMINI_API_KEY` for Production and Preview, then redeploy.
2. **Publish at least one guide**: Admin → Guides. The guide "Akhmet" is still a draft. Until a guide is published, travellers see "our team assigns a free guide".
3. **Payment details for transfers**: Admin → Payments → **Offline payments** (`/admin/payments/offline`): set the Kaspi phone/IBAN that travellers pay to.
4. **Email**: create a Resend key and verify your domain, so travellers get confirmations.
5. **Photo uploads**: connect Vercel Blob.
6. **PayPal** (optional): add sandbox keys, test a payment (below), then switch to live.
7. **Prices**: check Admin → Pricing (transport per km, guide day rate, service fee %, prepayment %). Places marked "Price not found" show that text to travellers. Add real prices only from official sources.
8. **Your own domain** (optional): Vercel → Domains, then update `NEXT_PUBLIC_SITE_URL`.
9. **Legal**: read /terms and /privacy and adjust them to your business (ИП name, BIN, address). Card acquiring in tenge needs an ИП/ТОО and a contract with Freedom Pay or CloudPayments; see `docs/PAYMENTS-KZ.md`.

## 3. Live test checklist (about 20 minutes, on your phone)

**As a tourist** (private/incognito window)
- [ ] Home page: type "lake" in the search and press Search. Explore shows the lakes.
- [ ] /build:
  - press Next without a place, and you see an error;
  - add 3 places, and the counter says 3 of 6;
  - Next shows the map with the route;
  - pick a date and 2 adults;
  - the guide step, then the review shows the price breakdown;
  - Pay asks you to sign in.
- [ ] Sign in with your email code and finish the booking. The booking page shows the Kaspi details and a PayPal button (if configured).
- [ ] Chat: "привет", "hello", "сколько стоит тур на 3 места?", "посоветуй гида", then an off-topic question. Each answer should fit the question.
- [ ] /events shows only upcoming events, soonest first.

**As the owner** (`/admin`)
- [ ] Bookings → open the test booking → "Mark as paid" (Kaspi, amount). The traveller's status changes to Paid, and they get an email (if Resend is set).
- [ ] The traveller's booking page now shows **Receipt**. Open it and print or save it as PDF.
- [ ] Admin → Booking → "Record a refund you already sent" for the full amount. The status becomes Refunded.
- [ ] Places: tick 2 places → Move to drafts → they disappear from /explore → Publish them again.
- [ ] Reviews / Events / Users / Audit log open. Every change above appears in the Audit log.
- [ ] Payments → Webhook log shows PayPal messages after a PayPal sandbox payment.

**As a guide**
- [ ] Owner: Admin → Users & roles → give your second email the Guide role. Sign in with it → /guide shows the guide workspace and **no** admin menu. Opening /admin redirects away.

**Automatic jobs** (no action needed; check once)
- [ ] Next morning: Admin → Events → Job log shows a nightly run (05:00 Almaty).
- [ ] An unpaid booking older than its payment hold shows **Expired** after the next hourly job.
