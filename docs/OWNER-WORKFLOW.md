# Owner workflow: places, guides, clients and payments

Sign in at **https://almaty-travel-guide.vercel.app/admin** with the owner's verified email, `aslansaid69@gmail.com`, using the one-time code. Owner access still comes from the server's `OWNER_EMAILS` allowlist; no shared password or public admin bypass was added.

## Daily work

The dashboard has four direct actions:

1. **Reply to clients** — `/admin/requests`: one inbox for flexible itineraries and guided bookings. “Needs reply” means the last client-visible message came from the traveller. Search by name, email or request ID. Managers still see only their assigned itinerary requests; the owner sees all. Guided bookings retain their existing staff access rules.
2. **Add a place** — `/admin/places/new`: enter the name, category, coordinates, region and description without an external provider. Create a draft, add photos/hours/prices in the editor, then publish. Unknown prices remain unknown. Public-source import is also available in the expandable section. An HTTPS photo URL avoids an upload API; use only images you own or have permission to publish.
3. **Add a guide** — `/admin/guides?add=1`: opens the profile editor directly. Enter the actual name, invitation email, languages, rate and service areas; review the profile and set it active. Add calendar windows below. Do not invent ratings or availability. Owner-managed public profiles do not need an AI or payment API. A guide accepting travel-desk assignments through their own account still needs the invitation/sign-in/terms flow. Use **Create invitation link** to copy a private 14-day link and send it yourself; no email API is required. The guide must verify the matching invitation email and accept the terms. Automatic email delivery is optional and requires a configured sender.
4. **Arrange payment** — `/admin/payments/offline`: private payment instructions, verified cash/bank-transfer receipts and recent payment records. The advanced payment desk still has receipt documents, cancellations and offline refund records.

## A free manager-assisted booking

The traveller selects places in `/build` and clicks **Request this trip · chat with our team**. Their selected stops, guests and date are carried into the itinerary request form. After submitting, the private conversation opens automatically. No account or card is needed for this request. The traveller should keep their private conversation link; it grants access to their plan and messages.

Open the request from the client inbox. Reply, adjust the itinerary and send the final quote with its cancellation terms. The traveller approves the quote, then selects **Pay on arrival**, if offered, to confirm the package and check capacity. A request or a chat message alone does not confirm availability or payment.

Agree cash or your own bank-transfer method in the private conversation. Add recipient instructions in the owner payment page if desired; clients see those instructions privately only after approving their quote. **Never request a card number, CVV, password or sign-in code in chat.** Confirm a bank transfer directly with your bank; a screenshot or a traveller saying “paid” is not proof of receipt.

Once money is actually received, select the confirmed itinerary package, enter the amount in its settlement currency, choose cash/bank transfer, enter a reference and check the verification box. Only the owner can record it. The database prevents duplicate receipt IDs and amounts greater than the outstanding approved balance. A receipt records money already received; the website does not initiate a charge, transfer or refund. Acknowledgments are not statutory tax invoices.

Guided bookings also have a private client/team thread at `/bookings/<id>#conversation`, with staff replies in their booking detail page. The existing card-checkout flow and short guide hold remain separate from manager-assisted itinerary requests. The free request path is the main builder action; it does not require a published guide or Stripe configuration.

## Almaty with Love bot

The built-in bot is the default mode and needs **no AI API key**. It reads published, non-closed places and their current descriptions, hours and prices when each question arrives. Weather, dated events, published guide rates, camera health and the shared travel-tip content are loaded for relevant questions. Private client information, guide contact details, internal notes and payment recipient instructions are excluded.

An owner edit or successful daily refresh is available to the next answer. This is retrieval from current site data, not model training. The bot marks stale forecasts, filters expired events, preserves guide rate units and directs uncertain questions to the human team. Its answers are limited to information the site actually has.

Manage it at `/admin/assistant`: enable/disable, conversation review, limits and answer mode. Optional Groq phrasing is available only if the owner explicitly chooses AI mode and supplies a free-tier key. Bot mode never calls an external language model, even when a key exists. Free-provider limits can change; the built-in bot remains available within the site's own limits.

## Cost and hosting boundaries

- These features add no paid API, payment subscription, AI usage or new dependency. The core workflow uses the existing database and hosting resources.
- Card processors charge transaction fees; Stripe is not a zero-fee payment system. It was not activated for live charges. See [Stripe pricing](https://stripe.com/pricing).
- Your bank may charge for transfers. The site cannot waive bank fees or automate verification without a bank integration.
- Hosted services still have quotas. [Vercel Hobby is for personal/non-commercial use](https://vercel.com/docs/plans/hobby); do not assume it is a free commercial hosting license. No paid upgrade was enabled. [Netlify states its Free plan supports commercial projects within its monthly credits](https://www.netlify.com/platform/); moving hosts would also require configuring the new authentication origin, environment and scheduler targets.
- Email, SMS, WhatsApp and AI are optional integrations. The private website inbox works without them. No payment credentials are collected by the built-in chat.

## Validation commands

```sh
npm test
npm run lint
npm run build
node --conditions=react-server --env-file=.env.platform-test --import tsx scripts/test-owner-workflow.ts
```

The last command is guarded to the isolated Neon test branch and rejects live payment/email/Telegram credentials. It tests publication and fresh bot answers, private conversation authorization/deduplication, owner-only receipts, concurrent receipt retries, overpayment rejection and inbox access. Fixtures are removed afterwards. Production builds automatically apply migrations through `016-offline-payment-details.sql`; test migrations on an isolated branch first.
