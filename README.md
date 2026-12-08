# Ego PFM — Self-Hosted Personal Finance & Credit Card Manager

A full-featured, self-hosted **Personal Financial Manager (PFM)** built for **personal use**, integrating with **Plaid**, **Next.js (App Router)**, **TypeScript**, **PostgreSQL + Prisma**, and **Tailwind CSS**.

> **Built for personal use & zero-cost self-hosting:** Connect your real bank accounts, credit cards, investments, and loans with **live transaction data** using **Plaid's free tier** (Sandbox & Limited Production), plug in your own Plaid API keys in minutes, host it for free on **Vercel** with a free-tier PostgreSQL database, and save it as a **Progressive Web App (PWA)** to carry around on your phone.

Styled with dark glassmorphism and glowing gradients inspired by [style-example.jpg](style-example.jpg).

---

## Table of Contents

- [Why Ego PFM?](#why-ego-pfm)
- [Features](#features)
- [Setting Up Plaid (Free Tier)](#setting-up-plaid-free-tier)
  - [1. Create a Free Plaid Account](#1-create-a-free-plaid-account)
  - [2. Plug In Your Keys](#2-plug-in-your-keys)
- [Local Development Setup](#local-development-setup)
- [Environment Variables Reference](#environment-variables-reference)
- [Deploying for Free on Vercel](#deploying-for-free-on-vercel)
- [Installing as a Mobile PWA](#installing-as-a-mobile-pwa)
- [Database Schema & Migrations](#database-schema--migrations)
- [Implementation Approaches & Data Inference](#implementation-approaches--data-inference)
  - [1. Inferring Net Worth & Reconnecting Accounts Without Data Loss](#1-inferring-net-worth--reconnecting-accounts-without-data-loss)
  - [2. Using Plaid Liabilities & Accounts to Infer Bills & Payment Status](#2-using-plaid-liabilities--accounts-to-infer-bills--payment-status)
  - [3. Credit Card Benefits Engine, Welcome Offer Eligibility & Historical Snapshots](#3-credit-card-benefits-engine-welcome-offer-eligibility--historical-snapshots)
  - [4. Cashflow Classification Heuristics](#4-cashflow-classification-heuristics)
  - [5. Architecture (Hexagonal DDD)](#5-architecture-hexagonal-ddd)
- [Customizing Ego PFM](#customizing-ego-pfm)

---

## Why Ego PFM?

Most personal finance apps either lock your data behind subscriptions, shut down, or limit how you track card perks and cashflow. Ego PFM gives you complete ownership:

- **Personal-first design**: Built by an individual for personal finance tracking—not as a multi-tenant SaaS—so you can tweak category rules, card perks, and cashflow heuristics directly in TypeScript.
- **Free live banking via Plaid**: Plaid's free tier (including Limited Production / Development access for personal items) provides live balances, `/transactions/sync` incremental updates, and `/liabilities/get` due dates and statement balances.
- **Simple environment-variable setup**: Fork the repo, drop your PostgreSQL URL, `SESSION_SECRET`, and Plaid keys into `.env.local` (or Vercel Environment Variables), and run—no complex third-party auth or secret vault required.
- **Instant Demo Mode**: In local and preview environments, test everything immediately with **Demo Login** and the **Seed Demo** button (`POST /api/seed`) before connecting any real bank accounts.

---

## Features

### Overview Dashboard
- **Net Worth Hero** ([`components/NetWorthHero.tsx`](components/NetWorthHero.tsx)): Aggregates Cash Assets (depository), Investment Assets, Credit Card Debt, Mortgage Debt, and Other Loans into Total Assets, Total Liabilities, and Net Worth.
- **Multi-Asset Account Cards** ([`components/AccountCards.tsx`](components/AccountCards.tsx)): Filter by account type (`depository`, `investment`, `credit`, `loan`) or click any card to scope dashboard metrics and transactions. Supports inline custom account renaming ([`components/EditAccountModal.tsx`](components/EditAccountModal.tsx)) that persists across Plaid re-syncs.
- **Cashflow Metrics & Interactive SVG Sankey** ([`components/OverviewMetrics.tsx`](components/OverviewMetrics.tsx), [`components/CashflowSankey.tsx`](components/CashflowSankey.tsx), [`lib/sankey.ts`](lib/sankey.ts)): Visualizes monthly inflow sources flowing into spending categories and Net Savings (or Savings Drawdown) with hover tooltips.

### Cashflow Breakdown
- **Monthly & Yearly Analysis** ([`components/CashflowBreakdown.tsx`](components/CashflowBreakdown.tsx)): Switch between monthly and yearly timeframes, filter across multiple accounts and categories, inspect income vs. expense breakdowns, and click any category to jump directly into the filtered transactions ledger.
- **Smart Transfer & Debt Filtering** ([`lib/cashflow.ts`](lib/cashflow.ts)): Automatically excludes internal bank transfers and credit card/loan payments from spend/income totals so moving money between accounts doesn't inflate your numbers.

### Bills & Statement Calendar
- **Calendar & Agenda Views** ([`components/BillsCalendarView.tsx`](components/BillsCalendarView.tsx)): Monthly calendar grid and agenda list showing credit card and loan due dates with status badges (`upcoming`, `due_soon`, `due_today`, `overdue`, `paid`).
- **Auto-Detected Payments & Overrides**: Automatically detects payment transactions against bills, supports marking bills paid/unpaid manually, and lets you override due dates (carrying your preferred due day forward to future months).
- **Bill Reminder Settings** ([`app/api/bills/notifications/route.ts`](app/api/bills/notifications/route.ts)): Configurable lead-day reminders, due-date alerts, and service worker push notification handlers ([`public/sw.js`](public/sw.js)).

### Credit Card Benefits Tracker
- **Automated Perk & Welcome Bonus Tracking** ([`components/BenefitsView.tsx`](components/BenefitsView.tsx), [`lib/benefits/`](lib/benefits/)): Tracks monthly, quarterly, semiannual, yearly, and one-time welcome bonus rules across your linked credit cards.
- **Built-in Card Configs**: Includes pre-configured rules and welcome offers for **Amex** (`amex_gold`, `amex_platinum`), **Chase** (`chase_sapphire_reserve`, `chase_sapphire_preferred`, `chase_united_quest`, `chase_united_explorer`, `chase_amazon_prime`, `chase_freedom_unlimited`, `chase_freedom_flex`, `chase_united_club`, `chase_ultimate_rewards`), **Capital One** (`capital_one_venture_x`), and Plaid Sandbox test cards (`TEST_CARD_CONFIGS` / `PLAID_DIAMOND_TEST_CONFIG`, automatically hidden when `VERCEL_ENV === "production"`).
- **Smart Welcome Offer Eligibility & History**: Automatically marks pre-existing/expired welcome offers as `ineligible` using transaction depth and liability payment dates (`evaluateWelcomeOfferEligibility`), lets you click any benefit to inspect matching transactions, shows daily spend pace needed for active welcome bonuses, and archives prior cycles in `AccountBenefitPeriodSnapshot`.

### Accounts & Transactions Ledger
- **Grouped Balance Sheet & Category Summaries** ([`components/AccountsView.tsx`](components/AccountsView.tsx)): View Depository, Investment, Credit (with credit utilization bars), and Loan accounts (with specific Mortgage, Auto, and Student icons), per-category total summaries, custom renaming, and deep-links to cashflow breakdowns.
- **Multi-Account Selection & Mobile Split View**: Select one or multiple accounts to filter the ledger together, with a dedicated mobile toggle between Accounts and Transactions and automatic scroll/jump-to-transactions.
- **Transactions Ledger** ([`components/TransactionsLedger.tsx`](components/TransactionsLedger.tsx)): Full-text search across merchants, descriptions, and categories; filter by Money Spent vs. Money In, category, date range, or multi-account; sort by Date or Amount; inspect pending status and modal transaction details.

### Authentication & Mobile PWA
- **Email & Password + Passkeys (WebAuthn) + Google OAuth + Demo Login** ([`lib/auth/`](lib/auth/)): Configurable email & password sign-in and account creation (enabled by default, using per-user salted `scrypt` hashing via `/api/auth/password/register` and `/api/auth/password/login`; set `EMAIL_PASSWORD_AUTH_ENABLED=false` to disable), passwordless biometric sign-in (Face ID / Touch ID / hardware keys via `@simplewebauthn/server`), optional Google OAuth, 30-day HTTP-only JWT database sessions, and a Demo login for non-production testing.
- **Installable Phone PWA** ([`app/manifest.ts`](app/manifest.ts), [`public/sw.js`](public/sw.js), [`lib/pwa-storage.ts`](lib/pwa-storage.ts)): Offline app-shell caching plus phone-only `IndexedDB` persistence so your accounts, transactions, stats, bills, benefits, and auth profile remain accessible offline on your phone.

### Optional Observability
- **OpenTelemetry Instrumentation** ([`instrumentation.ts`](instrumentation.ts), [`lib/tracing.ts`](lib/tracing.ts)): Built-in `@vercel/otel` and `@prisma/instrumentation` support for Grafana Cloud Tempo, Axiom, Honeycomb, or a local collector.

---

## Setting Up Plaid (Free Tier)

Plaid makes it possible to pull live balances, transactions, and credit/loan liabilities directly from your financial institutions without paying for an enterprise aggregator.

### 1. Create a Free Plaid Account

1. **Sign up for a Plaid Developer account**: [https://dashboard.plaid.com/signup](https://dashboard.plaid.com/signup)
2. **Retrieve your API keys**: Go to **Team Settings → Keys** at [https://dashboard.plaid.com/keys](https://dashboard.plaid.com/keys).
   - You will see your `client_id` and environment-specific `secret` keys (`Sandbox` and `Production` / `Limited Production` depending on your account onboarding).
3. **Understand the Plaid environments** (configured via `PLAID_ENV`):
   - **Sandbox (`sandbox`)**: Completely free with unlimited mock institutions. Sign in inside Plaid Link using username `user_good` and password `pass_good` to test linking cards, checking accounts, investments, and loans.
   - **Limited Production / Development (`production` or `development`)**: Plaid's free tier provides limited live Item connections for personal testing and development. Check your Plaid Dashboard access level—modern Plaid accounts use **Limited Production** (under `production`) for free personal live-bank testing, while legacy accounts may still use `development`.
4. **Products used by Ego PFM** (configured in [`lib/plaid.ts`](lib/plaid.ts)):
   - `Products.Transactions` (required, `days_requested: 365`)
   - `Products.Liabilities` (listed in `optional_products`, so depository-only banks still link cleanly if they don't support Liabilities)
   - Country code: `US` (`CountryCode.Us`)

> **Note on OAuth banks in Plaid (e.g., Chase, Capital One, Amex):** In the Plaid Dashboard under **Team Settings → API → Allowed redirect URIs**, make sure you allow your deployment origin if required by your institution's OAuth flow.

### 2. Plug In Your Keys

Set the Plaid environment variables in `.env.local` (for local development) or in your Vercel Project Settings → Environment Variables (for production):

```env
PLAID_CLIENT_ID=your_client_id
PLAID_SECRET=your_secret
PLAID_ENV=sandbox # or "development" / "production"
```

Once set, sign in to the app and click **Link Credit Card** in the header (or Profile on mobile) to connect institutions via Plaid Link, and **Resync** to pull updated balances, liabilities, and incremental transactions.

---

## Local Development Setup

### Prerequisites
- Node.js 20+ and npm
- Docker (for local PostgreSQL) or any PostgreSQL instance

### 1. Clone and Install
```bash
git clone <your-repo-url>
cd <repo-directory>
npm install
```

### 2. Start Local PostgreSQL
```bash
npm run docker:up
```
This starts PostgreSQL (`postgres:18-alpine`) on port `5432` with database `plaid_pfm` ([`docker-compose.yml`](docker-compose.yml)).

### 3. Configure Environment
```bash
cp .env.example .env.local
```
Set your database connection, session secret, and Plaid keys in `.env.local`:
```env
POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public
POSTGRES_URL_NON_POOLING=postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public
SESSION_SECRET=replace-with-a-long-random-string-at-least-32-chars
PLAID_CLIENT_ID=your_client_id
PLAID_SECRET=your_sandbox_secret
PLAID_ENV=sandbox
```
Optionally set `EMAIL_PASSWORD_AUTH_ENABLED=false` to disable email/password login, add `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` if you want Google OAuth, or add `OTEL_*` variables if you want OpenTelemetry tracing.

### 4. Run Database Migrations & Start Dev Server
```bash
npm run db:migrate
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 5. Run Tests
```bash
npm test          # Vitest unit & service test suite
npm run test:db   # Database connectivity check
```

---

## Environment Variables Reference

All supported environment variables are documented in [`.env.example`](.env.example).

| Variable | Required | Default / Example | Description |
| :--- | :--- | :--- | :--- |
| `POSTGRES_URL` | **Yes** | `postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public` | Pooled PostgreSQL connection URL used by Prisma (`DATABASE_URL` also works as a runtime fallback). |
| `POSTGRES_URL_NON_POOLING` | **Yes** | `postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public` | Direct (non-pooled) PostgreSQL URL used by `prisma migrate` (`directUrl`). |
| `SESSION_SECRET` | **Yes (Prod)** | `openssl rand -hex 32` | Secret key (32+ chars) used to sign 30-day HTTP-only session JWTs (`NEXTAUTH_SECRET` also accepted; falls back to a dev placeholder locally). |
| `PLAID_CLIENT_ID` | **Yes (for Plaid)** | — | Plaid Client ID from [dashboard.plaid.com/keys](https://dashboard.plaid.com/keys). Required to link accounts or resync live bank data. |
| `PLAID_SECRET` | **Yes (for Plaid)** | — | Plaid Secret matching `PLAID_ENV`. Required to link accounts or resync live bank data. |
| `PLAID_ENV` | Optional | `sandbox` | Plaid environment (`sandbox`, `development`, or `production`). |
| `EMAIL_PASSWORD_AUTH_ENABLED` | Optional | `true` | Enables email & password sign-in and registration (salted `scrypt`). Set to `false` (or `0`, `no`, `off`) to hide email/password login and rely solely on Passkeys / Google OAuth. |
| `GOOGLE_CLIENT_ID` | Optional | — | Enables "Sign in with Google" when set together with `GOOGLE_CLIENT_SECRET`. |
| `GOOGLE_CLIENT_SECRET` | Optional | — | Google OAuth client secret (callback: `https://<your-domain>/api/auth/google/callback`). |
| `RP_ID` | Optional | Inferred from `host` header | WebAuthn Passkey Relying Party ID override (e.g., your custom domain). |
| `APP_ORIGIN` | Optional | Inferred from `proto` + `host` | WebAuthn Passkey & OAuth origin override (e.g., `https://finance.example.com`). |
| `POSTGRES_SCHEMA` | Optional | `public` (`stage` on Vercel Preview) | Explicit PostgreSQL schema override (`DB_SCHEMA` also accepted). |
| `OTEL_SERVICE_NAME` | Optional | `ego-pfm` | Service name shown in OpenTelemetry trace waterfalls. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Optional | — (no-op when empty) | OTLP collector/backend endpoint to enable OpenTelemetry tracing. |
| `OTEL_EXPORTER_OTLP_HEADERS` | Optional | — | OTLP auth headers (e.g., `Authorization=Bearer ...` for Grafana Tempo, Axiom, or Honeycomb). |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | Optional | `http/protobuf` | OTLP transport protocol used by `@vercel/otel`. |

### Optional OpenTelemetry (OTel) Configuration

Tracing is pre-wired via `@vercel/otel` and `@prisma/instrumentation` in [`instrumentation.ts`](instrumentation.ts) and [`lib/tracing.ts`](lib/tracing.ts), and is **completely optional**:
- **Disabled by default**: Leave `OTEL_EXPORTER_OTLP_ENDPOINT` blank and the app runs with zero external telemetry overhead (no-op tracer).
- **Enable anytime**: Populate `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, and `OTEL_EXPORTER_OTLP_PROTOCOL` in `.env.local` or Vercel Environment Variables. Ready-to-copy templates for **Grafana Cloud Tempo**, **Axiom**, **Honeycomb**, and a **local Docker OTel Collector** are included in [`.env.example`](.env.example).

---

## Deploying for Free on Vercel

You can run Ego PFM completely free using **Vercel Hobby** + a free-tier PostgreSQL provider (**Neon**, **Supabase**, or **Prisma Postgres**).

### 1. Provision a Free PostgreSQL Database
Create a free PostgreSQL database on [Neon](https://neon.tech/) or [Supabase](https://supabase.com/) and copy both:
- Pooled connection string → `POSTGRES_URL`
- Direct (non-pooling) connection string → `POSTGRES_URL_NON_POOLING`

*(Note: [`lib/prisma.ts`](lib/prisma.ts) automatically normalizes URLs with `pgbouncer=true` so serverless pooled connections don't hit prepared-statement errors.)*

### 2. Deploy to Vercel
1. Push your fork to GitHub and import it in [Vercel](https://vercel.com/new).
2. Set the **Build Command** to:
   ```bash
   npm run vercel-build
   ```
   `vercel-build` runs `prisma generate && npx tsx scripts/db-deploy.ts && next build`.
3. Add **Environment Variables** in Vercel Project Settings:
   - `POSTGRES_URL`
   - `POSTGRES_URL_NON_POOLING`
   - `SESSION_SECRET` (generate one with `openssl rand -hex 32`)
   - `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` (`production` / `development` / `sandbox`)
   - *(Optional)* `EMAIL_PASSWORD_AUTH_ENABLED` — enabled (`true`) by default for email/password login & registration; set to `false` to rely solely on Passkeys / Google OAuth.
   - *(Optional)* `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — for Google OAuth sign-in (add `https://<your-domain>/api/auth/google/callback` as an Authorized Redirect URI in Google Cloud Console).
   - *(Optional)* `RP_ID` and `APP_ORIGIN` — Passkeys automatically infer `rpID` and `origin` from `x-forwarded-host` / `x-forwarded-proto`, so only set these if using a custom proxy setup.
   - *(Optional)* `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_PROTOCOL` — for OpenTelemetry tracing.

### Automatic Staging vs. Production Schema Isolation
[`lib/prisma.ts`](lib/prisma.ts) and [`scripts/db-deploy.ts`](scripts/db-deploy.ts) isolate Vercel environments using PostgreSQL schemas:
- **Production** (`VERCEL_ENV=production`) targets schema `public`, excludes Sandbox test cards (`TEST_CARD_CONFIGS`) from benefits, and hides the **Seed Demo** button in the UI.
- **Preview / PR branches** (`VERCEL_ENV=preview`) automatically target schema `stage`, so preview migrations never touch your production tables.

---

## Installing as a Mobile PWA

Ego PFM is designed to feel like a native dark-mode finance app on your phone ([`app/manifest.ts`](app/manifest.ts), [`app/layout.tsx`](app/layout.tsx), [`public/sw.js`](public/sw.js)):

- **iPhone / iPad (Safari)**:
  1. Open your deployed Vercel URL in Safari and sign in (you can register **Face ID / Touch ID** as a Passkey right in Auth/Profile).
  2. Tap the **Share** button → **Add to Home Screen**.
- **Android (Chrome)**:
  1. Open your deployed Vercel URL in Chrome.
  2. Tap the menu (`⋮`) → **Install app** (or **Add to Home screen**).

### What Happens in Standalone Phone Mode?
When launched from your home screen on a phone (`isDownloadedOnPhone()` in [`lib/pwa.ts`](lib/pwa.ts)), Ego PFM unlocks phone-specific capabilities:
- **Offline App Shell**: [`public/sw.js`](public/sw.js) caches static assets and navigation fallback while bypassing `/api/` HTTP caching.
- **Local IndexedDB Cache** ([`lib/pwa-storage.ts`](lib/pwa-storage.ts), [`lib/indexed-db.ts`](lib/indexed-db.ts)): Persists accounts, transactions, stats, cashflow breakdowns, bills, benefits, and cached auth profile in `IndexedDB` (`ACCOUNTS`, `TRANSACTIONS`, `STATS`, `KEY_VALUE` stores) so you can check balances, transactions, perks, and upcoming bills even offline, with an automatic [`OfflineBanner`](components/OfflineBanner.tsx) when disconnected.
- **Safe-Area & Mobile Bottom Nav**: Respects iOS notch/home-indicator safe areas and switches to a bottom navigation bar ([`components/BottomNav.tsx`](components/BottomNav.tsx)).

---

## Database Schema & Migrations

Defined in [`prisma/schema.prisma`](prisma/schema.prisma) using PostgreSQL:

| Model | Table | Purpose |
| :--- | :--- | :--- |
| `User` | `users` | User identity (`email`, `name`, `image`) owning all links, accounts, bills, statements, and auth credentials. |
| `PasskeyCredential` | `passkey_credentials` | WebAuthn public keys, counters, transports, and device nicknames (`"iPhone Face ID"`). |
| `Session` | `sessions` | Database-backed 30-day session tokens paired with HTTP-only JWT cookies for revocation support. |
| `PlaidLink` | `plaid_links` | Connected Plaid Items storing `access_token`, `item_id`, `institution_id`, `sync_cursor` (for incremental sync), and `status`. |
| `Account` | `accounts` | Normalized bank, investment, credit card, and loan accounts (`plaid_account_id`, `type`, `subtype`, `mask`, balances, `limit_amount`, `color_gradient`) plus liability fields (`next_payment_due_date`, `next_payment_amount`, `last_payment_amount`, `last_payment_date`, `minimum_payment_amount`). |
| `Transaction` | `transactions` | Synced transactions (`amount`, `date`, `authorized_date`, `name`, `merchant_name`, `category`, `category_detailed`, `pending`, `payment_channel`, `notes`). |
| `AccountBenefitState` | `account_benefit_states` | Current-period evaluation state per `(accountId, benefitId)` tracking `periodStart`, `periodEnd`, `spentAmount`, `status` (`active` / `completed` / `expired` / `ineligible`), and `lastTransactionDateApplied`. |
| `AccountBenefitPeriodSnapshot` | `account_benefit_period_snapshots` | Archived historical snapshots of past benefit cycles (`periodLabel`, `spentAmount`, `status`, `matchingTransactionIds`). |
| `Bill` | `bills` | Persisted and overridden bills (`statementAmount`, `minimumAmountDue`, `dueDate`, `dueDateOverride`, `statementDate`, `source`, `isFinalized`, `isPaid`, `paidDate`, `isPaidOverridden`, `paidTransactionIds`, `autoPayEnabled`). |
| `BillNotificationSettings` | `bill_notification_settings` | Per-user reminder preferences (`enabled`, `leadDays`, `notifyOnDueDate`, `pushSubscription`). |
| `Statement` | `statements` | Statement records keyed by `(accountId, dueDate)` tracking `statementDate`, `statementAmount`, `minimumDue`, `isFinalized`, and `source` (`plaid_liability` \| `transaction_derived` \| `manual`). |

---

## Implementation Approaches & Data Inference

A core goal of Ego PFM is turning raw, inconsistent bank feeds into actionable financial insights without forcing manual spreadsheet entry.

### 1. Inferring Net Worth & Reconnecting Accounts Without Data Loss
- **Balance Sheet Rollup** ([`lib/db/prisma-postgres.ts`](lib/db/prisma-postgres.ts) & [`lib/dashboard-helpers.ts`](lib/dashboard-helpers.ts)):
  - `depository` → `cashAssets`
  - `investment` → `investmentAssets`
  - `credit` → `creditDebt`
  - `loan` → inspected by `subtype` and account name (`"mortgage"` → `mortgageDebt`, otherwise → `otherDebt`)
  - `netWorth = (cashAssets + investmentAssets) - (creditDebt + mortgageDebt + otherDebt)`
- **Account Signature Matching on Reconnect** ([`domains/plaid/services/PlaidService.ts`](domains/plaid/services/PlaidService.ts)):
  - Plaid may assign a new external `account_id` if you re-link an institution. `exchangeAndLinkAccount` matches incoming accounts against existing DB accounts using `(userId, institution, mask, type, subtype)`, preserving your internal `Account.id`, custom display name, card gradient, historical transactions, bills, and benefit states while updating `plaid_account_id`.

### 2. Using Plaid Liabilities & Accounts to Infer Bills & Payment Status
Because Plaid `/liabilities/get` varies widely across card issuers and loan servicers (and only exposes the latest cycle), Ego PFM combines live liabilities with account and transaction inference ([`lib/plaid.ts`](lib/plaid.ts), [`domains/bills/services/BillsService.ts`](domains/bills/services/BillsService.ts)):

1. **Cross-Product Liability Normalization** (`extractNormalizedLiabilities` in [`lib/plaid.ts`](lib/plaid.ts)):
   - Normalizes `credit`, `mortgage`, `student`, `loan`, and `line_of_credit` arrays into a unified `NormalizedAccountLiability` shape (`nextPaymentDueDate`, `nextPaymentAmount`, `minimumPaymentAmount`, `lastPaymentAmount`, `lastPaymentDate`, `lastStatementIssueDate`, `lastStatementBalance`, `isOverdue`).
   - Gracefully degrades when an institution doesn't support Liabilities (e.g., depository-only banks).
2. **Due Date Priority Cascade** (`resolveAccountBillDueDate` in [`domains/bills/services/BillsService.ts`](domains/bills/services/BillsService.ts)):
   - **Priority 1 — Live Liability**: Uses `account.next_payment_due_date` when it falls in the target month.
   - **Priority 2 — Carried Manual Override**: If you manually changed a prior month's due date (`dueDateOverride`), that day-of-month is automatically carried forward as an override for future months (clamped to month length).
   - **Priority 3 — Saved Historical Liability Day**: Reuses the day-of-month from a previously synced `next_payment_due_date`.
   - **Priority 4 — Deterministic Heuristic Fallback**: Uses account name keywords (`mortgage`/`rent` → 1st, `sapphire` → 18th, `gold` → 22nd, etc.) or a deterministic account-ID hash (`deriveAccountDueDay`).
3. **Statement Closing Date & Historical Reconstruction**:
   - Infers statement closing date (`deriveStatementClosingDate`) as 1 month prior to the due date.
   - For historical months (before Plaid's current liability window), reconstructs past bills from actual payment transactions in that month.
   - For installment loans without live liability amounts, `deriveLoanMonthlyAmount` inspects prior bills and past loan payment transactions—filtering out full-principal outliers (`>= 50%` of `current_balance`)—so your monthly calendar doesn't mistakenly show your entire mortgage principal as due.
4. **Automatic Payment Matching (`guessBillPayment`)**:
   - Scans transactions for payment keywords (`AUTOPAY`, `PAYMENT - THANK YOU`, `EPAY`, etc.), Plaid payment categories (`loan_payments`, `credit_card_payment`), or negative-amount matches within the bill's payment window (statement date → due date + 30 days for credit cards; calendar month minus a 6-day early grace window for loans).
   - Tracks `paidTransactionIds` so a single payment transaction is never double-counted across two bills, while always respecting explicit `isPaidOverridden` user toggles.

### 3. Credit Card Benefits Engine, Welcome Offer Eligibility & Historical Snapshots
Card perks live in typed TypeScript configs ([`lib/benefits/cards/`](lib/benefits/cards/)) rather than brittle DB tables, while per-account progress is persisted in `AccountBenefitState` and `AccountBenefitPeriodSnapshot` ([`domains/benefits/services/BenefitsService.ts`](domains/benefits/services/BenefitsService.ts), [`lib/benefits/evaluator.ts`](lib/benefits/evaluator.ts)):

- **Resilient Card Matching** (`matchCardConfig` in [`lib/benefits/config.ts`](lib/benefits/config.ts)): Normalizes `℠`, `™`, `®`, and attached `SM` suffixes (`"UnitedSM Explorer"` → `"united sm explorer"`) and matches against `OFFICIAL_NAME_TO_CARD_ID_MAP` and `matchNames` substrings.
- **Plaid PFC Prefix & Keyword Category Matching** (`categoryMatchesTarget` in [`lib/categories.ts`](lib/categories.ts)): Evaluates benefit category criteria using normalized Plaid Personal Finance Category prefixes (`FOOD_AND_DRINK`, `TRAVEL`, etc.) and category keywords rather than UI display strings.
- **Rebate vs. Purchase Credits**:
  - `CreditType.REBATE` (statement credits) matches `Math.abs(tx.amount)` so both charges and negative statement credits evaluate cleanly; `CreditType.PURCHASE` (e.g., Uber Cash, DoorDash stipends) tracks qualifying spend.
  - Marketplace facilitator preservation (`resolveIngestedTransactionName` in [`PlaidService.ts`](domains/plaid/services/PlaidService.ts)): Checks `original_description` and `counterparties` during sync so DoorDash grocery/convenience orders don't lose their `"DoorDash"` context when Plaid normalizes the merchant to `"Walgreens"`.
- **Welcome Offer Eligibility Inference** (`evaluateWelcomeOfferEligibility` in [`lib/benefits/evaluator.ts`](lib/benefits/evaluator.ts)):
  - Because Plaid often returns ~60–90+ days of history on initial link, older existing credit cards shouldn't show expired welcome bonuses as active. The evaluator inspects: (1) elapsed `timeLimitDays` window, (2) pre-link transaction history depth (`>= 60` days before `Account.createdAt`), (3) `Account.lastPaymentDate` predating the earliest synced transaction, and (4) pre-link payment cycle / early payment heuristics—persisting `BenefitStatus.INELIGIBLE` (part of `TERMINAL_BENEFIT_STATUSES`) so it isn't re-evaluated needlessly.
  - For eligible active `one_time` signup bonuses, calculates `dailyPaceNeededRounded` toward the spend target.
- **Incremental Reloads & Archiving**: `shouldReloadBenefitsForAccount` skips re-evaluation unless new transactions arrived after `AccountBenefitState.updatedAt` or a billing period rolled over, archiving past periods into `AccountBenefitPeriodSnapshot`.

### 4. Cashflow Classification Heuristics
In [`lib/cashflow.ts`](lib/cashflow.ts), `classifyCashflowTransaction` classifies every transaction into `"inflow"`, `"outflow"`, or `"excluded"` in strict precedence order:
1. **Exclude `$0` transactions**.
2. **Whitelist real cashflow first**: P2P (`Venmo`, `Zelle`, `Cash App`, `PayPal`), `Checks` (with guards against `"ALLY BANK CHK"` abbreviations), and `Brokerage / Dividends / Interest Yield`.
3. **Exclude internal money movement**: Credit card & loan bill payments (`CC_PAYMENT_KEYWORDS`, `loan_payments`, and non-retailer credits on credit/loan accounts) and inter-account transfers (with travel-transfer guards like `"Airport Transfer Shuttle"`).
4. **Default**: Positive Plaid amounts = `"outflow"`, negative amounts = `"inflow"`.

### 5. Architecture (Hexagonal DDD)
See [`docs/architecture.md`](docs/architecture.md) for the full layout:
- `app/api/` — Thin Next.js App Router HTTP handlers (`requireAuth` → domain service).
- `domains/<domain>/` — `models/`, `ports/`, `adapters/`, `services/`, wired in [`domains/container.ts`](domains/container.ts).
- `app-services/` — Typed frontend API clients.
- `lib/` — Cross-domain engines (`cashflow.ts`, `sankey.ts`, `categories.ts`, `benefits/`, `plaid.ts`, `auth/`, `pwa-storage.ts`).

---

## Customizing Ego PFM

Because you own the codebase, adapting it to your personal setup is straightforward:

| What you want to customize | Where to edit | Notes |
| :--- | :--- | :--- |
| **Add or edit credit cards & perks** | [`lib/benefits/cards/`](lib/benefits/cards/) & [`lib/benefits/config.ts`](lib/benefits/config.ts) | Add a `CardConfig` to `amex.ts`, `chase.ts`, `capital_one.ts`, or create a new issuer file and register it in `PRODUCTION_CARD_CONFIGS` + `OFFICIAL_NAME_TO_CARD_ID_MAP`. Uses enums from [`lib/benefits/constants.ts`](lib/benefits/constants.ts). Run `npm test -- --run lib/benefits/config.test.ts` to verify invariants. *(Also includes an agent skill at [`.agents/skills/add-credit-card-benefits/SKILL.md`](.agents/skills/add-credit-card-benefits/SKILL.md).)* |
| **Tweak cashflow exclusions / whitelists** | [`lib/cashflow.ts`](lib/cashflow.ts) | Customize P2P apps, brokerage patterns, transfer keywords, or refund heuristics; verify with `npm test -- --run lib/cashflow.test.ts`. |
| **Customize spending categories & icons** | [`lib/categories.ts`](lib/categories.ts) | Map Plaid Personal Finance Categories (`plaidPfcPrefixes`) and custom keywords to high-level categories. |
| **Adjust bill due-date heuristics** | [`domains/bills/services/BillsService.ts`](domains/bills/services/BillsService.ts) | Update `deriveAccountDueDay` or `CC_PAYMENT_KEYWORDS` if your bank uses unique payment memo formats. |
| **Customize demo seed portfolio** | [`domains/seed/data/sample-override-accounts.json`](domains/seed/data/sample-override-accounts.json) | Edit the mock checking, savings, investment, mortgage, loan, and credit card dataset used by **Seed Demo**. |
| **Rebrand PWA name, colors & icons** | [`app/manifest.ts`](app/manifest.ts), [`app/layout.tsx`](app/layout.tsx), [`public/`](public/) | Update `name`, `short_name`, `theme_color`, and replace `icon-*.png` / `apple-icon.png`. |
| **Swap persistence or add endpoints** | [`domains/`](domains/) & [`lib/db/types.ts`](lib/db/types.ts) | Implement any `RepositoryPort` interface to swap or extend storage without rewriting domain services. |
