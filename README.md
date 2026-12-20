# Bechedaw.com - Server API

Backend API for **Bechedaw.com**, a role-based community buy-and-sell marketplace for pre-owned goods.

## Tech Stack

- **Runtime:** Node.js (ESM) + Express 5 + TypeScript
- **Database:** MongoDB (native driver)
- **Auth:** Better Auth (MongoDB adapter + JWT plugin) & `jose`
- **Payments:** Stripe Checkout
- **Media:** Multer + ImgBB
- **AI:** Google Gemini (`@google/genai`)
- **Validation & Security:** Zod, Helmet, CORS, Morgan, `express-rate-limit`

## Project Structure

```text
src/
├── config/       # Env validation, MongoDB client, Better Auth config
├── lib/          # ApiError, response helpers, asyncHandler
├── middleware/   # Validation, 404, error handler (auth/RBAC added in S3)
├── modules/      # Feature modules: <name>/{routes,controller,service,validation}.ts
├── scripts/      # Seed scripts (e.g. seedAdmin.ts)
├── types/        # Shared domain enums and MongoDB document interfaces
├── app.ts        # Express app setup
└── server.ts     # Entry point and graceful shutdown
```

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your values.
3. Run development server:
   ```bash
   npm run dev
   ```
4. Build and start for production:
   ```bash
   npm run build
   npm start
   ```
5. Seed initial admin user:
   ```bash
   npm run seed:admin
   ```

## Scripts

- `npm run dev` — start with `tsx watch`
- `npm run build` — compile TypeScript to `dist/`
- `npm start` — run compiled server (`dist/server.js`)
- `npm run typecheck` — run `tsc --noEmit`
- `npm run seed:admin` — idempotently seed the admin account

## API Response Format

```json
{
  "success": true,
  "message": "Description",
  "data": {}
}
```

## Health Check

- `GET /api/health`
