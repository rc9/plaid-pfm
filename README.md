# Ego PFM - Personal Finance & Credit Card Manager

A sleek, modern Personal Financial Manager (PFM) integrating with **Plaid**, built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS**.

Styled with luminous glassmorphism and vibrant glowing gradients inspired by [style-example.jpg](file:///Users/riley/dev/personal/plaid-pfm/style-example.jpg).

---

## Features

- **Multi-Card Navigation**: Seamlessly navigate across all your connected credit cards and bank accounts with interactive visual cards and pill navigation tabs.
- **Cashflow & Metrics**: Instant tracking of all money coming in (Income / Credits) and money being spent (Expenses), net cashflow surplus/deficit, and total credit debt.
- **Transactions Ledger**:
  - Full-text search across merchants, transaction names, and categories
  - Filter by transaction type (**Money Spent** vs. **Money In**)
  - Filter by category (Dining, Travel, Tech, Groceries, Shopping, Entertainment, etc.)
  - Sort by **Date** (newest/oldest) or **Amount** (highest/lowest)
  - Interactive transaction cards with category icons, pending status, account tags, and modal detail inspection
- **Plaid Integration**:
  - Connect credit cards and bank accounts via **Plaid Link**
  - Incremental cursor-based sync using Plaid's `/transactions/sync`
  - Balance updates and automatic categorization
- **Instant Demo Seeder**: Includes 1-click demo data loading so you can test and explore the full interface immediately.

---

## Database Layer (PostgreSQL + Prisma)

The database layer is powered by **PostgreSQL** with **Prisma ORM** (`PrismaPostgresAdapter` in [`src/lib/db/prisma-postgres.ts`](file:///Users/riley/dev/personal/plaid-pfm/src/lib/db/prisma-postgres.ts)).

### Local Development (Docker Postgres)
Start the local PostgreSQL container using Docker Compose:

```bash
npm run docker:up
```

Configure your `.env`:
```env
POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public
POSTGRES_URL_NON_POOLING=postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public
```

Run migrations:
```bash
npm run db:migrate
```

### Production (Supabase / Neon / AWS RDS / Vercel Postgres)
Set `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING` in your deployment environment variables and run `npm run db:deploy`.

### Staging vs. Production Database Isolation
Staging and pull request preview environments are completely decoupled from production tables and migrations using PostgreSQL **schemas**:
- **Production** uses schema `public` (`public.users`, `public.accounts`, `public._prisma_migrations`).
- **Staging / Preview** uses schema `stage` (`stage.users`, `stage.accounts`, `stage._prisma_migrations`).

When building on Vercel Preview (`VERCEL_ENV=preview`), the application automatically defaults to schema `stage`. Migrations run via `npm run vercel-build` only alter the `stage` schema, ensuring production tables and customer data are never touched prior to merging to `main`.

Commands for managing staging:
```bash
# Deploy migrations specifically to stage schema
npm run db:deploy:stage

# Push schema directly to stage schema
npm run db:push:stage

# Verify stage database schema isolation
npm run test:stage-db
```

---

## Getting Started

### 1. Install dependencies
```bash
npm install
```

### 2. Configure Environment (Optional for demo mode)
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
Add your Plaid Developer credentials (from [dashboard.plaid.com](https://dashboard.plaid.com/)):
```env
PLAID_CLIENT_ID=your_client_id
PLAID_SECRET=your_sandbox_secret
PLAID_ENV=sandbox
```

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the app.

### 4. Verify Database Switching
You can run the built-in database test script:
```bash
npm run test:db
```
