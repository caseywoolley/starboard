# Starboard

Starboard is a local-first bookmark manager with a native-feeling UI, built on
Next.js. Reads are served instantly from an in-memory cached layer (TanStack DB
collections hydrated from IndexedDB/localStorage) while a durable Postgres
database (Neon on Vercel, or any DATABASE_URL) is the cloud source of truth for
writes and cross-device sync.

## Architecture

- **Cache-first reads**: the app boots from local IndexedDB + localStorage.
  A single `GET /api/preload` hydrates in-memory TanStack DB collections, but an
  empty preload never wipes a populated local cache.
- **Per-user data**: every user's rows are scoped by their Clerk `userId`
  (`src/lib/current-user.ts`). The proxy gate (`src/proxy.ts`) protects all
  routes and pages.
- **Durable storage**: Drizzle ORM over Postgres (`postgres` driver). Schema in
  `src/db/schema.ts`. Runtime bootstrapping (idempotent DDL + system "value
  interfaces" seed) happens in `src/lib/db.ts` via `instrumentation.ts`, so the
  DB self-heals on first boot — committed migrations in `src/db/migrations` are
  the canonical record.
- **Favicons**: per-domain images cached on disk (`data/favicons`) + Postgres
  (`domain_favicons`), fetched lazily from Google's favicon service.

## Setup

1. Create a **Clerk** application at <https://dashboard.clerk.com> and copy the
   publishable + secret keys.
2. Create a **Postgres** database — Neon (<https://neon.tech>) or use
   "vercel db push" to provision Vercel Postgres — and copy its connection
   string.
3. Copy `.env.example` → `.env.local` and fill in:
   ```env
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   DATABASE_URL=postgres://...
   ```
4. Install and run:
   ```bash
   npm install
   npm run dev
   ```

In the Clerk dashboard, set the **Sign-in** and **Sign-up** URLs to:

- Production: `https://starboard-smoky.vercel.app/sign-in` and
  `https://starboard-smoky.vercel.app/sign-up`
- Local: `http://localhost:3000/sign-in` and `http://localhost:3000/sign-up`

On first boot, `instrumentation.ts` runs the idempotent bootstrap so no manual
migration step is required. To regenerate the committed migration files from the
schema:

```bash
npx drizzle-kit generate
```

To apply migrations to a remote database manually (optional; the runtime
bootstrap already keeps the schema current):

```bash
npx drizzle-kit push --force
```

## Local vs deployed

The app reads `DATABASE_URL` at runtime. Locally, point it at any Postgres
instance (e.g. a Neon branch, or a local `postgres` container). On Vercel, add
the same three environment variables to the project settings; the deployed app
uses the production database automatically.

## Scripts

- `npm run dev` — dev server
- `npm run build` — production build
- `npm test` — in-memory unit tests (no database required)