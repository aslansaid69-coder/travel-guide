# CLAUDE.md — Almaty Travel Guide

@AGENTS.md

## Always use Graphify (owner's standing instruction)

Before reviewing, debugging or changing code, build/refresh the code knowledge graph and query it
instead of grepping blindly (https://github.com/Graphify-Labs/graphify, code-only = local, no API key):

```bash
python3 -m venv /tmp/gvenv && /tmp/gvenv/bin/pip install "graphifyy[sql]"   # once per machine
GRAPHIFY_BACKEND=none /tmp/gvenv/bin/graphify update .                       # after every change / git pull
/tmp/gvenv/bin/graphify explain "authorize" --all                           # who calls what
/tmp/gvenv/bin/graphify path "proxy.ts" "staff_roles"                         # how two things connect
/tmp/gvenv/bin/graphify query "where are payments marked paid?"
```

Output lives in `graphify-out/` (git-ignored; `GRAPH_REPORT.md` = overview). `.graphifyignore` excludes
`node_modules`, `.next`, data and assets. Work stage by stage: audit a stage with the graph, fix, test, commit.

## Hard rules (owner, 29 Nov 2026)

- **Everything must be free** for the owner: no paid APIs, no card-required plans. Allowed: Leaflet + OSM tiles
  (attribution), OSRM public routing with haversine fallback, Nominatim/Overpass, Wikipedia/Wikimedia Commons,
  OpenTripMap (free key), Vercel Blob (free tier) for uploads, Groq free API (Llama) for AI with a built-in FAQ
  fallback, Stripe Checkout card-only in test mode. **No Google Places.**
- Never commit secrets; never invent prices or facts ("price not found" instead).
- Every step: `npm run lint`, `npm test`, `npm run build`, commit, push, verify on the deployed site.
- Production migrations run automatically on Vercel production builds (`vercel.json` → `npm run vercel-build`
  → `scripts/predeploy.ts`). If a build cannot reach the DB the deploy fails and the old version keeps serving.

## Environments (Dec 2026)

- Vercel team `atik24`, project `almaty-travel-guide` (Hobby plan). CLI: `vercel link --project almaty-travel-guide --scope atik24`,
  `vercel env ls`, `vercel logs`. Secret values are write-only (`vercel env pull` returns placeholders for sensitive vars).
- Neon project `old-dream-49782525`: branch `production` (default) → Vercel Production; branch `preview`
  (`br-late-leaf-b907grlp`) → Vercel Preview (`DATABASE_URL*`, own `NEON_AUTH_COOKIE_SECRET`/`CRON_SECRET`,
  `PREVIEW_MIGRATE=true` so preview builds migrate only that branch). Local dev uses Postgres + the Neon HTTP shim.
- App-level error pages: `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx`, `app/loading.tsx`.

## Stack

- **Next.js 16.4 (App Router) + React 19.3 + TypeScript (strict) + Tailwind CSS 4.** Next 16 differs from older versions:
  read `node_modules/next/dist/docs/` before using an API. `middleware.ts` is renamed to **`proxy.ts`**.
  Build uses webpack (`next build --webpack`).
- **Database:** Neon Postgres via `@neondatabase/serverless` (`lib/db.ts` → `database()` tagged-template SQL).
  **No ORM.** Schema lives in ordered SQL files in `migrations/` applied by `scripts/migrate.ts`.
  Many entities (catalog items, settings, guides) are stored as `jsonb` and validated with **zod** schemas
  (`lib/hub/types.ts`, `lib/platform/types.ts`).
- **Auth:** Neon Auth (`@neon/auth`), email one-time-code sign-in, proxied by `app/api/auth/[...path]/route.ts`.
  Roles: OWNER / ADMIN / GUIDE / TOURIST (+ legacy PARTNER). Pure RBAC in `lib/auth/roles.ts` (`can`, `PERMISSIONS`);
  server helpers in `lib/auth/session.ts` (`currentUser`, `authorize(permission)` for actions/APIs,
  `requirePage(permission)` for pages). OWNER comes only from `OWNER_EMAILS`; other roles live in `staff_roles`.
  `proxy.ts` runs Neon Auth's middleware (validates + refreshes the session, redirects to sign-in) and, for
  `/admin/**`, checks the role from the signed session cookie; every page/action/handler re-checks on the server.
  Two auth layers still coexist: new code uses `authorize`/`requirePage`; legacy dispatchers use `requireStaff`.
  Legacy helpers `lib/hub/access.ts` (`staffSession`, `requireStaff`) map DB `manager` → `admin`.
- **Payments:** Stripe hosted Checkout + webhook `app/api/payments/webhook/route.ts` (`lib/platform/commerce.ts`).
- **Maps:** Leaflet + OpenStreetMap tiles (`components/tours/route-map.tsx`); road routes from the free public OSRM server (`lib/routing/osrm.ts`) with haversine fallback.
- **Places discovery:** OSM Nominatim / Wikipedia / OpenTripMap (`lib/places/providers/*`); photos from Wikimedia Commons or admin uploads to Vercel Blob (`lib/uploads.ts`).
- **Hosting:** Vercel (Node 22). Scheduled jobs via GitHub Actions OIDC (`.github/workflows`) or QStash.

## Layout

```
app/                 pages + route handlers (api/hub/[...path], api/platform/[...path] are big dispatchers)
app/admin/*          staff workspaces (hub, guides, payments, research, updates, cameras)
components/hub       public catalog/planner/map + travel-desk admin UI (admin.tsx is large)
components/platform  guides, checkout, trip, assistant (extras.tsx), payments admin
lib/hub              catalog, plans, bookings, routing, discovery, security helpers (HttpError, origin, body, limit)
lib/platform         guides, commerce (Stripe), research, assistant, payouts, jobs
lib/{cameras,updates,weather}  live cameras, daily source refresh, weather
migrations/          NNN-name.sql, additive + rerunnable (IF NOT EXISTS / CREATE OR REPLACE)
scripts/             migrate, schedules, integration tests (need a separate Neon branch)
tests/               node:test unit tests (`*.test.ts`, run through tsx)
data/                curated seed JSON (places, cameras, events, site)
docs/                setup / ops / architecture notes
```

## Commands

```bash
npm ci
npm run dev            # http://localhost:3000
npm test               # unit tests (node --test via tsx)
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm run build          # production build (must pass)
npm run db:migrate         # applies pending migrations (tracked in schema_migrations) using .env.local
npm run db:migrate:status  # dry run: lists pending migrations
npm run db:migrate:prod    # same runner, env taken from the shell (CI / production)
```

Run migrations against a **Neon dev branch** first; never run integration scripts against production.

Local integration tests (real Postgres via a Neon HTTP shim, no cloud needed):

```bash
LOCAL_PG_URL=postgres://postgres:postgres@localhost/travel_it node --import tsx scripts/dev/neon-http-shim.ts &
export NEON_HTTP_SHIM=http://localhost:4444/sql DATABASE_URL=postgres://postgres:postgres@db.local/travel_it
node --import tsx scripts/migrate.ts && npm run test:local-db
```

## Feature map (Nov 2026 upgrade)

- Places: `lib/places/*` (providers osm/opentripmap/wikipedia behind `PlaceProvider`), admin `app/admin/places`, public `app/places/[slug]`.
- Pricing: `lib/pricing/estimate.ts` (`estimateTour`, pure, tested) + `lib/pricing/settings.ts`; server wrapper `lib/tours/service.ts` (`quoteTour`).
- Tours: builder `app/build`, booking page `app/bookings/[id]`, lifecycle `lib/tours/status.ts`, payments `lib/tours/payments.ts`.
- Payments: `lib/payments/*` (`PaymentProvider`, Stripe); webhook `app/api/payments/webhook` routes `metadata.kind=tour` events.
- Guides: matching `lib/guides/match.ts`; owner editor `components/platform/admin-guides.tsx`.
- Reviews: `lib/reviews/store.ts` (verified-trip only, optional photos, approve/hide/delete).
- Assistant: `app/api/assistant` (NDJSON) → `lib/assistant/run.ts` (place matching + estimate → one Groq call; built-in FAQ fallback in `faq.ts`); widget `components/assistant/chat.tsx`.

## Environment variables

See `.env.example` (authoritative list). Core: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_AUTH_BASE_URL`,
`NEON_AUTH_COOKIE_SECRET`, `OWNER_EMAILS`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`. AI: `GROQ_API_KEY`
(server only, free). Uploads: `BLOB_READ_WRITE_TOKEN`. Places: `OPENTRIPMAP_API_KEY` (optional). Payments: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
Everything except `NEXT_PUBLIC_*` is server-only — never import secrets into client components.

## Conventions

- TypeScript strict, **no `any`**; validate every external input (request bodies, query, provider responses) with zod.
- Authorization is enforced **on the server** for every page, route handler and server action — never only in UI.
  Throw `HttpError(status, message)`; route dispatchers turn it into JSON.
- State-changing requests: `origin(request)` (same-origin check) + `limit(request, key, max)` (DB rate limit).
- Every admin mutation writes to `admin_audit` via `recordAudit()` (`lib/audit.ts`: who, role, action, target, details, IP, time).
  For changes that must be atomic with their log entry use `sql.transaction([change, auditQuery(actor, await auditContext(), ...)])`.
  Never return a Neon query from an `async` function you want to run later — queries are thenables and execute when awaited.
- New admin pages live under `app/admin/*` (layout enforces `admin.access`), use server actions that start with
  `authorize(...)`, validate `FormData` with zod (`lib/admin/form.ts`) and paginate via `lib/admin/list.ts`.
- Money is integer minor units (`*_minor`) + ISO currency. Never invent prices: unknown stays `null` / "not found".
- Migrations: add a new numbered file, keep it idempotent, register it in `scripts/migrate.ts`. Never edit an applied one.
- UI copy supports EN/RU (`components/hub/language.tsx`); keep both when adding strings.
- Respect provider terms: OSM attribution (ODbL), Nominatim max 1 request/second with a User-Agent, Commons author/licence.
