# Taking payments in Kazakhstan — options (Dec 2026)

Short version: **today the site takes payments for free** using:
- **Kaspi or bank transfer**: the owner confirms receipt in the admin.
- **PayPal**: sandbox until switched to live.
- **Stripe Checkout**: test mode.

A Kazakh card acquirer (CloudPayments or Freedom Pay) is the next step once there is a registered business (ИП/ТОО) and a signed contract. Kaspi Pay has no public website-checkout API for small merchants.

Researched on 4 Dec 2026 from public pages only. Rates and terms are **not published** by the KZ providers. They are set in the contract, so nothing below quotes a price.

## Comparison

| Provider | Who can connect | Website checkout | Test mode | Webhooks | Cost |
|---|---|---|---|---|---|
| **Kaspi transfer** (current) | Anyone with a Kaspi account | No (manual: traveller sends to the phone/IBAN, owner clicks "Mark paid") | n/a | n/a | Free for transfers between Kaspi clients |
| **Kaspi Pay** (QR / remote payment) | Businesses with Kaspi Pay | No public e-commerce API found. Kaspi's partner API covers the Kaspi.kz marketplace and the Smart POS terminal, not standalone sites. | — | — | Commission per Kaspi Pay tariff |
| **CloudPayments KZ** | Legal entities and ИП registered in KZ (or RU) | Yes (widget / API, Public ID + API secret) | Yes (test cards) | Yes (Check / Pay / Fail / Refund notifications) | Commission per contract; payout in KZT on the next 1–3 business days |
| **Freedom Pay (ex-PayBox)** | KZ businesses after questionnaire, documents and a signed connection act | Yes (Merchant API, hosted page) | Yes: every new merchant starts in test mode (`test-api.freedompay.kz`, `pg_testing_mode=1`) | Yes (result URL callbacks, signed) | Commission per contract (shown in the merchant cabinet); not returned on refunds |
| **Stripe** (current, test mode) | Stripe does not onboard Kazakhstan businesses | Yes | Yes | Yes (verified signature) | — |
| **PayPal** (current) | Personal or business PayPal account (KZ supported) | Yes (Orders v2) | Yes (sandbox) | Yes | PayPal fee per transaction; charged in USD (converted at the NBK rate) |

## Recommendation

1. **Now (free):** keep Kaspi transfer + PayPal. The admin already handles:
   - marking a transfer as paid;
   - recording a refund sent by Kaspi/bank/cash;
   - PayPal refunds through the API.
2. **When a ИП is registered:** apply to **Freedom Pay** or **CloudPayments**. Both:
   - accept Kazakh cards in tenge;
   - have a test mode and signed webhooks.

   The site's `PaymentProvider` interface (`lib/payments/types.ts`) was built for this. A new provider needs four methods:
   - `createCheckout` (create a payment, return the redirect URL);
   - `refund`;
   - `configured` / `testMode`;
   - a webhook route that verifies the signature and calls `applyPaymentEvent()`.

   Duplicate protection, the amount check, booking statuses, emails, the receipt page and the webhook log are shared and need no changes.
3. **Kaspi Pay online:** ask Kaspi business support whether remote payment ("удалённая оплата") can be used for a website. No public API was found.

## How the payment flow works (provider-agnostic)

1. The traveller books, and the booking is **pending** with a payment hold.
2. Checkout opens at the provider. Money is never marked paid by the browser.
3. The provider sends a **signed webhook**. `applyPaymentEvent()` then:
   - records the event id in `payment_events`; a duplicate delivery does nothing;
   - checks that the amount and currency match what we asked for (a mismatch is never marked paid);
   - moves the booking to **paid**, emails the traveller (with a receipt link), the owner and the guide;
   - logs the result. The log is shown at **Admin → Payments → Webhook log**.
4. Staff move the booking **paid → confirmed → completed**.
5. If the hold runs out without payment, the hourly job marks it **expired** and frees the guide. A payment that still arrives later is kept and flagged for refund.
6. Refunds:
   - card/PayPal: through the provider, and the webhook finalises the status;
   - transfer/cash: recorded by the owner.

   A full refund sets the booking to **refunded**.

Statuses: `pending → paid → confirmed → completed`, plus `cancelled`, `expired` and `refunded`.

## Sources

- CloudPayments KZ connection details: https://leelooai.atlassian.net/wiki/spaces/DOC/pages/3965190181/Connecting+CloudPayments
- Freedom Pay Merchant API (test mode, connection act): https://freedompay.kz/docs-en/merchant-api/intro
- Freedom Pay rules (commission not returned on refunds): https://freedompay.kz/en/rules
- Kaspi partner API (marketplace): https://guide.kaspi.kz/partner/ru/shop/api
- Kaspi Pay tariff: https://guide.kaspi.kz/cdn/content/pay/documents/tarifniy-plan-Kaspi-Pay.pdf
