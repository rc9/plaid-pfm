# Aura PFM - Personal Finance & Credit Card Manager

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

## Interchangeable Database Layer (SQLite Locally, PostgreSQL in Prod)

The database layer is abstracted behind a clean interface (`DatabaseAdapter` in [`src/lib/db/types.ts`](file:///Users/riley/dev/personal/plaid-pfm/src/lib/db/types.ts)). It automatically switches based **solely on configuration** without needing any code changes:

### 1. Local Development (SQLite)
By default, the app uses **SQLite** stored locally at `./data/pfm.db`. No database servers, Docker, or external connections required!

```env
NEXT_PUBLIC_DATABASE_TYPE=sqlite
SQLITE_PATH=./data/pfm.db
```

### 2. Production (PostgreSQL)
In production (or if using Supabase, Neon, AWS RDS, Vercel Postgres), simply set:

```env
NEXT_PUBLIC_DATABASE_TYPE=postgres
POSTGRES_URL=postgresql://user:password@host:5432/dbname?sslmode=require
```

Tables, indices, and relationships are automatically provisioned if they do not exist.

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
