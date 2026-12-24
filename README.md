# Bechedaw.com — Server API

Backend REST API for **Bechedaw.com**, a role-based community marketplace for pre-owned goods built with Express 5, TypeScript (ESM), MongoDB native driver, Better Auth (JWT + JWKS), Stripe Checkout, ImgBB, and Google Gemini.

- **Live API URL:** `https://bechedaw.nayanbddm.vercel.app/api
- **Client Repo:** `https://github.com/nayancsbd/Bechedaw-Client`
- **Server Repo:** `https://github.com/nayancsbd/Bechedaw-Server`

---

## Key Features

- **Authentication & RBAC (Challenge 3):** Better Auth with MongoDB adapter (`users` collection), JWT plugin (`EdDSA` / JWKS), `jose` verification on every protected route, fresh MongoDB role/ban checks, session revocation on ban, and strict seller approval gating (`403 Seller account pending approval`).
- **Modular Marketplace APIs:** Categories (CRUD + delete protection + live counts), Public & Advanced Listings Search (Challenge 2 — MongoDB filtering, escaped-regex search, multi-condition, price range, sort, pagination, text index), Seller Listing CRUD (ownership, order locks, soft delete), Admin Listing Moderation, Seller Applications & Approval Workflow, User Profile (strict Zod) & Wishlist.
- **Orders & Strict Status Machine:** DB-sourced price snapshots, reuse of unpaid pending orders, `pending → confirmed → shipped → delivered | cancelled | refunded`, `statusHistory` audit trail, refund requests, and notifications.
- **Stripe Payments:** Checkout Session creation (server-side DB amount, open-session reuse), raw-body webhook signature verification, idempotent `finalizePayment` shared with `/api/payments/verify`, unique partial index (`payments_one_paid_per_order`), automatic refund if listing sold concurrently, admin Stripe refunds & revenue summary. No manual mark-paid endpoint.
- **Reviews & Trust Score:** Delivered orders only, one review per order (`reviews_order_unique`), seller trust score aggregation, safe public projections, and home page testimonials.
- **Notifications & Uploads:** Paginated in-app notifications with unread count; ImgBB image uploads (5 MB, JPEG/PNG/WebP, MIME + magic-byte validation, rate-limited public upload).
- **MongoDB Aggregation Analytics (Challenge 4):** `$facet`, `$lookup`, `$group`, `$dateToString` pipelines for User, Seller, and Admin dashboards with 12-month zero-filled chart arrays. Revenue excludes refunded and cancelled orders.
- **Bechedaw Assistant (Challenge 1):** Backend-only Google Gemini assistant (`@google/genai`) with function calling (`search_listings`, `get_categories`), safe-field projections, anti-hallucination prompt, rate limiting, and friendly `429`/`502` error handling.
- **Security Hardening:** Helmet, CORS pinned to `CLIENT_URL` with credentials, Morgan logging, `1mb` body limits, rate limits on auth/write/upload/AI routes, centralized `ensureIndexes()`, and zero stack traces in production.

---

## Test Credentials (after `npm run seed:demo`)

| Role | Email | Password |
|---|---|---|
| Admin | Configured via `.env` (`ADMIN_EMAIL`) | Configured via `.env` (`ADMIN_PASSWORD`) |
| Seller (approved) | `seller1@bechedaw.demo` | `DemoSeller1` |
| Seller (approved) | `seller2@bechedaw.demo` | `DemoSeller1` |
| Seller (pending) | `pending@bechedaw.demo` | `DemoSeller1` |
| Buyer (`user`) | `buyer1@bechedaw.demo` | `DemoBuyer1` |
| Buyer (`user`) | `buyer2@bechedaw.demo` | `DemoBuyer1` |
| Buyer (`user`) | `buyer3@bechedaw.demo` | `DemoBuyer1` |

Stripe test card: `4242 4242 4242 4242` (any future date, any 3-digit CVC).

---

## npm Packages Used

**Dependencies:** `@better-auth/mongo-adapter`, `@google/genai`, `better-auth`, `cookie-parser`, `cors`, `dotenv`, `express`, `express-rate-limit`, `helmet`, `jose`, `mongodb`, `morgan`, `multer`, `nanoid`, `stripe`, `zod`.

**Dev Dependencies:** `@types/cookie-parser`, `@types/cors`, `@types/express`, `@types/morgan`, `@types/multer`, `@types/node`, `tsx`, `typescript`.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in values (never commit `.env`):

| Variable | Purpose |
|---|---|
| `PORT` | HTTP server port (default `5000`; on macOS use `5001` if AirPlay uses `5000`) |
| `NODE_ENV` | `development`, `production`, or `test` |
| `CLIENT_URL` | Exact allowed frontend origin for CORS & Stripe redirects |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `DB_NAME` | Database name (default `bechedaw`) |
| `BETTER_AUTH_SECRET` | 32+ char random secret for Better Auth |
| `BETTER_AUTH_URL` | Public base URL of this server (used as JWT `iss` & `aud`) |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Optional Google OAuth client secret |
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_test_...` / `sk_live_...`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) |
| `STRIPE_CURRENCY` | Charge currency (default `usd`) |
| `STRIPE_BDT_PER_USD` | BDT to USD conversion rate (default `120`) |
| `IMGBB_API_KEY` | ImgBB upload API key |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Gemini model ID (default `gemini-3.5-flash-lite`) |
| `ADMIN_NAME` | Initial seeded admin display name |
| `ADMIN_EMAIL` | Initial seeded admin email |
| `ADMIN_PASSWORD` | Initial seeded admin password (min 6 chars, uppercase + lowercase) |

---

## Local Development

```bash
npm install
cp .env.example .env
npm run seed:demo
npm run dev
```

### Available Scripts

- `npm run dev` — start dev server with `tsx watch`
- `npm run build` — compile TypeScript to `dist/`
- `npm start` — run compiled server (`node dist/server.js`)
- `npm run typecheck` — type-check without emitting
- `npm run seed:admin` — idempotently seed admin account from `.env`
- `npm run seed:categories` — idempotently seed 8 marketplace categories
- `npm run seed:demo` — idempotently seed admin, demo sellers/buyers, 8 categories, 24 listings, 4 orders/payments, and 3 reviews

Health check: `GET /api/health`
API security & regression test guide: [docs/api-tests.md](docs/api-tests.md)

---

## Deployment

### Option A — Vercel (Serverless)

Included: `vercel.json`, `api/index.ts` (with `bodyParser: false` so Stripe receives the raw body), and `src/handler.ts` (global-cached Express initialization).

1. Push repo to GitHub and import into Vercel.
2. Add all environment variables above (`NODE_ENV=production`, `BETTER_AUTH_URL=https://<server-domain>`, `CLIENT_URL=https://<client-domain>`).
3. Deploy — Vercel runs `npm run build` and routes all traffic to `/api/index`.

### Option B — Render / Railway (Persistent Node)

Included: `render.yaml` (`buildCommand: npm install && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health`).

### Production Checklist

- `GET https://<server-domain>/api/health` returns `200`.
- Register Stripe webhook endpoint:
  - URL: `https://<server-domain>/api/payments/webhook`
  - Events: `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed`
  - Copy signing secret into `STRIPE_WEBHOOK_SECRET`.
- If using Google OAuth, add Authorized Redirect URI in Google Cloud Console:
  - `https://<server-domain>/api/auth/callback/google`
- Confirm `CLIENT_URL` matches the deployed frontend origin exactly (no trailing slash).
- Confirm `BETTER_AUTH_URL` matches the deployed server origin exactly (no trailing slash).
- Run `npm run seed:demo` once against the production database (or `seed:admin` + `seed:categories`).
