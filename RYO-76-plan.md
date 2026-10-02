# Plan: Track Credit Card Benefit Spending (RYO-76)

This plan outlines the approach to implement credit card benefit tracking, checking transactions against spending limits, periodic frequencies, and one-time signup bonuses.

## 1. Schema Definition

We will create a robust, easily updatable configuration for card benefits. It includes a specific flag for signup bonuses which have a time limit and do not recur.

```typescript
// src/lib/benefits/types.ts

// 'one_time' is used for signup bonuses that do not recur
export type BenefitPeriod = 'monthly' | 'quarterly' | 'semiannually' | 'yearly' | 'one_time';
export type BenefitType = 'credit' | 'spend_threshold' | 'signup_bonus';

export interface BenefitCriteria {
  // Array of substrings to match against Plaid transaction merchantName or name (case-insensitive)
  merchants?: string[];
  // High-level categories to match (e.g., 'TRAVEL', 'FOOD_AND_DRINK')
  highLevelCategories?: string[];
  // Exclude specific Plaid detailed categories (e.g., to ignore credit card payments)
  excludeDetailedCategories?: string[];
}

export interface BenefitRule {
  id: string;             // Unique identifier (e.g., 'amex_gold_dining')
  name: string;           // Display name (e.g., '$10 Monthly Dining Credit')
  period: BenefitPeriod;  // Reset frequency ('one_time' for signup bonuses)
  limit: number;          // Target amount (e.g., 4000 for a signup bonus threshold)
  type: BenefitType;      // 'credit', 'spend_threshold', or 'signup_bonus'
  
  // For 'one_time'/'signup_bonus', we define the time limit from account opening date
  timeLimitDays?: number; // e.g., 90 for 3 months

  criteria: BenefitCriteria;
}

export interface CardConfig {
  id: string;             // e.g., 'amex_gold'
  name: string;           // e.g., 'Amex Gold'
  // Substrings to auto-match against the Plaid Account `name` or `officialName`
  matchNames: string[];   
  benefits: BenefitRule[];
}
```

## 2. Configuration (`benefits-config.ts`)

We will implement the initial configuration prioritizing the requested cards:

*   **Amex Gold**: $10/mo Dining, $10/mo Uber Cash. (Optional: 60k points signup bonus after $4,000 spend in 6 months - `timeLimitDays: 180`).
*   **Amex Platinum**: $200/yr Airline Fee, $15/mo Uber Cash, $50 semiannual Saks, $20/mo Digital Entertainment, $12.95/mo Walmart+.
*   **Chase Sapphire Reserve (CSR)**: $300/yr Travel credit.
*   **Chase United Quest**: $125/yr United flight credit, PQP spending thresholds.
*   **Generic Signup Bonus**: We will create a flexible rule for any card to add a `signup_bonus` tracking (e.g., "Spend $4,000 in first 3 months").

## 3. Database Schema Update

Instead of calculating benefit progress on the fly on every page load, we will persist the evaluated state in the database. This state will keep track of the last processed transaction date so that future syncs only apply new data incrementally.

```prisma
// Example Prisma schema addition
model AccountBenefitState {
  id                        String   @id @default(cuid())
  accountId                 String   @map("account_id")
  benefitId                 String   @map("benefit_id")     // Maps to BenefitRule.id
  periodStart               DateTime @map("period_start")
  periodEnd                 DateTime @map("period_end")
  spentAmount               Float    @map("spent_amount")
  
  // Cursor to track the latest transaction date applied to this state
  // Used to filter and apply only new data during subsequent syncs
  lastTransactionDateApplied String? @map("last_transaction_date_applied")
  
  updatedAt                 DateTime @updatedAt @map("updated_at")

  account Account @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@unique([accountId, benefitId])
  @@map("account_benefit_states")
}
```

## 4. Backend Logic & Plaid Sync

1.  **Account Matching**: During the Plaid sync process, match `account.officialName` against the `matchNames` in the `CardConfig` to determine applicable benefits.
2.  **Date Windowing**: 
    *   For recurring periods, calculate the start and end dates relative to the current date. If a new period has started, reset the `spentAmount` and `lastTransactionDateApplied`.
    *   For `signup_bonus` / `one_time`, calculate the end date by adding `timeLimitDays` to the Account's `createdAt` or earliest transaction date.
3.  **Incremental Transaction Evaluation & Persistence**:
    *   The sync job will fetch new transactions from Plaid (no webhooks used; just pulling new data).
    *   For each account and applicable benefit, fetch transactions where `date > state.lastTransactionDateApplied`.
    *   Evaluate only these new transactions against the `BenefitCriteria` (excluding payments for spend thresholds) and sum the Plaid `amount`.
    *   Add this new sum to the existing `spentAmount` in the `AccountBenefitState` and update `lastTransactionDateApplied` to the date of the most recent processed transaction.

## 5. UI Components

**New Dedicated Tab**: We will create a completely new top-level page/tab (e.g., `/benefits`) for tracking credit card benefits and signup bonuses, rather than mixing it into the existing Dashboard or Accounts pages.

*   **`BenefitsDashboard`**: The main container for the new tab, managing the layout and fetching the evaluated `AccountBenefitState` data.
*   **`BenefitTrackerCard`**: A component displaying the matched credit card and a list of its benefits, fetching data directly from the newly persisted `AccountBenefitState`.
*   **`BenefitProgressBar`**: A visually clean progress bar showing `$ Spent / $ Limit`.
    *   It will display a special "Signup Bonus" badge for one-time bonuses.
    *   It will display the time remaining (e.g., "Resets in 12 days" or "Ends in 45 days").

## 6. Execution Steps

1.  Update `prisma/schema.prisma` with the new `AccountBenefitState` model (including the new cursor field) and run migrations.
2.  Create `src/lib/benefits/types.ts` and `src/lib/benefits/config.ts`.
3.  Implement the incremental evaluation logic in `src/lib/benefits/evaluator.ts`.
4.  Modify the Plaid sync pipeline to trigger the benefit evaluation logic after a sync, incrementally applying only the newly synced transactions.
5.  Create a new `/benefits` route in the Next.js app and build out the new UI components.
