# Primezora Computers

Next.js 16 App Router storefront built with React, TypeScript, Tailwind CSS,
Supabase Auth/PostgreSQL/Storage, and Prisma ORM 7. The application is designed
for Vercel serverless deployment; no long-running application server or
client-side database credentials are required.

## Backend modes

- Development defaults to `demo`. Catalog and admin demo data remain in the
  browser; demo checkout is not sent to the store.
- Production defaults to `live`. Demo mode is deliberately rejected in
  production. Live requests never silently fall back to demo data.
- `PRIMEZORA_BACKEND_MODE=live` can be used locally after configuring a
  separate development database and the required services.

The database schema and initial migration are in `prisma/`. The migration
enables row-level security and revokes direct `anon`/`authenticated` table
access; application data is accessed through server API routes.

## Local development

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and leave
   `PRIMEZORA_BACKEND_MODE=demo`.
3. Run `npm run dev`.

The Prisma CLI loads `.env` and `.env.local`. Do not point local development at
the production database. Demo mode requires no database, admin credentials,
Supabase project, or Upstash account.

## Configure a live backend

Create a Supabase project and configure these variables in the local ignored
`.env.local` file or the deployment provider's private environment settings:

- `DATABASE_URL`: Supabase PostgreSQL connection for runtime requests. Use the
  Transaction Pooler for serverless traffic.
- `DIRECT_DATABASE_URL` or `MIGRATION_DATABASE_URL`: direct or Session Pooler
  connection for Prisma migrations. The migration URL overrides the direct
  URL.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase
  customer authentication. These are public values; authorization is verified
  server-side.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, and `ADMIN_SESSION_SECRET`: separate
  single-admin credentials. Run `npm run admin:setup` in a private interactive
  terminal to generate the password hash and session secret; configure the
  email separately. Do not paste secrets into chat or commit them.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`: shared production
  rate limiting. Protected production APIs fail closed without a working shared
  limiter.

Checkout does not ask for or collect payment. Customers submit the order first,
then confirm details with the store through WhatsApp.

After setting production variables, set `PRIMEZORA_BACKEND_MODE=live` (or omit
it in production), run the database migration, and deploy. The live catalog is
initially empty; sign in at `/admin` and add categories/products after the
migration. No demo orders or customer records are seeded into a live database.

## Database commands

```bash
npm run prisma:generate
npm run db:migrate:status
npm run db:migrate:deploy
```

`db:migrate:deploy` connects to the configured migration database and changes
its schema. Review the migration and confirm the target URL before running it.
Do not run it against production without an approved deployment window and
backup. Migrations are not run automatically during `next build`.

The initial migration creates products, categories, customers, orders and
items, reviews, storefront settings, audit logs, and order-status history. It
does not create Supabase Auth users, storage buckets, or Redis resources.

## Implemented live features

- Public catalog and category APIs, product availability refresh, and
  database-backed storefront content/announcements.
- Server-priced checkout with stock reservation, idempotency, customer-order
  association when signed in, order lookup by checkout email, and no payment
  selection or collection.
- Live checkout orders are stored in PostgreSQL and shown in the admin
  dashboard's Recent orders panel and the full Orders panel. After a successful
  live order, the dashboard refreshes orders every 30 seconds while active.
  Checkout opens a prefilled WhatsApp message to +94 77 878 2675. If the
  browser blocks that window, the order confirmation page provides a link.
- Customer Supabase Auth, profile, and order-history APIs.
- Admin session authentication; product/inventory, category, order, and
  storefront-content management; and audited order transitions.
- Product reviews require a signed-in customer with a completed purchase.

The database retains legacy payment fields and receipt-review routes for
compatibility; new orders use “no payment selected.” Email notifications and
online payments are not implemented.

## Validation

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Live integration checks require private Supabase and Upstash configuration.
Free service tiers have quotas, storage limits, and possible inactivity
pauses; confirm current provider terms and Vercel's commercial-use terms before
launch. “Free tier” does not guarantee uninterrupted or unlimited service.
