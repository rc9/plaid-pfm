---
name: add-credit-card-benefits
description: >-
  Use this skill when adding or updating a credit card's benefits configuration
  in this repository (from a card name, benefit description, or website URL).
  Guides researching card perks, mapping transaction-trackable benefits to
  CardConfig and BenefitRule schemas, creating a modular card file under
  lib/benefits/cards/, registering it in lib/benefits/config.ts, and adding
  unit tests.
---

# Add Credit Card Benefits

Credit card benefit rules are configured in TypeScript under `lib/benefits/` (not in a Prisma table; `AccountBenefitState` and `AccountBenefitPeriodSnapshot` store per-account evaluation progress keyed by `benefitId`).

## Key Files

- [lib/benefits/types.ts](lib/benefits/types.ts) — `CardConfig`, `BenefitRule`, `BenefitCriteria`, `BenefitPeriod`, `BenefitType`, `CreditType`
- [lib/benefits/constants.ts](lib/benefits/constants.ts) — `DEFAULT_PAYMENT_EXCLUSIONS`
- [lib/benefits/evaluator.ts](lib/benefits/evaluator.ts) — `transactionMatchesCriteria` and period window calculation
- [lib/benefits/cards/](lib/benefits/cards/) — Per-bank `CardConfig[]` sets (`amex.ts`, `chase.ts`, `capital_one.ts`, etc.)
- [lib/benefits/config.ts](lib/benefits/config.ts) — `PRODUCTION_CARD_CONFIGS`, `OFFICIAL_NAME_TO_CARD_ID_MAP`, `matchCardConfig`
- [lib/benefits/config.test.ts](lib/benefits/config.test.ts) — Card matching, rule structure, criteria matching, and invariant tests

## Steps

### 1. Gather Card & Benefit Details

- If a URL is provided, fetch/read the page to extract the official card name, network, welcome offer, statement credits, spend thresholds, and anniversary perks.
- If only a card name is provided, search the web for the issuer's official benefits page.
- Separate **transaction-trackable benefits** from **passive perks**:
  - **Include**: Statement credits (`credit` with `creditType: 'rebate'`), direct purchase stipends (`credit` with `creditType: 'purchase'`, e.g., Uber Cash / DoorDash), annual/periodic spend thresholds (`spend_threshold`), and welcome/signup bonuses (`signup_bonus`).
  - **Exclude**: Passive perks without transaction tracking (e.g., Priority Pass lounge access, rental car elite status, point/mile earning multipliers like 2x/5x, travel/purchase insurance).

### 2. Map to `CardConfig` & `BenefitRule`

Add the `CardConfig` object to the appropriate bank file under `lib/benefits/cards/<bank>.ts` (e.g., `amex.ts`, `chase.ts`, `capital_one.ts`), or create a new bank file exporting `<BANK>_CARD_CONFIGS: CardConfig[]` if the issuer doesn't have one yet:

- **`id`**: Unique `snake_case` identifier (e.g., `capital_one_venture_x`, `chase_sapphire_preferred`).
- **`name`**: Official card marketing name.
- **`shortName`**: Concise display name (e.g., `Venture X`).
- **`matchNames`**: Lowercase substrings matched against Plaid `account.name` and `account.official_name` (include common abbreviations, with/without issuer name, and without trademark symbols).
- **`cardGradient`**: Tailwind gradient classes (e.g., `'from-purple-500 via-indigo-500 to-blue-600'`).
- **`cardNetwork`**: `'AMEX' | 'VISA' | 'MASTERCARD' | 'DISCOVER'`.
- **`benefits`**: Array of `BenefitRule` entries:
  - `id`: Unique `<short_card_id>_<benefit_slug>` (never reuse an ID across cards; changing an existing ID orphans `AccountBenefitState` rows).
  - `period`: `'monthly' | 'quarterly' | 'semiannually' | 'yearly' | 'one_time'` (use `'yearly'` for multi-year credits like Global Entry / TSA PreCheck since `yearly` is the longest recurring window).
  - `limit`: Dollar cap for credits, or required spend target for `spend_threshold` / `signup_bonus`.
  - `type`: `'credit' | 'spend_threshold' | 'signup_bonus'`.
  - `creditType`: `'rebate'` (default, statement credit) or `'purchase'` (direct stipend/credit). Set explicitly on `'credit'` rules.
  - `rewardDescription`: Short human-readable label (e.g., `'$300 Travel Credit'`, `'75,000 Capital One Miles'`).
  - `timeLimitDays`: Required window in days for `'one_time'` / `'signup_bonus'` rules (e.g., `90` for 3 months, `180` for 6 months).

#### `BenefitCriteria` Matching Rules (Important!)

In `transactionMatchesCriteria` ([lib/benefits/evaluator.ts](lib/benefits/evaluator.ts)):

1. `excludeDetailedCategories` and common credit card payment keywords are checked **first** (always include `excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS` on `spend_threshold` and `signup_bonus` rules).
2. `merchants`, `highLevelCategories`, and `descriptionKeywords` are **OR'd together**:
   - For **merchant-specific credits** (e.g., Global Entry/TSA PreCheck, Dunkin', Resy, Netflix), specify `merchants` (and optionally `descriptionKeywords`) **without** adding a broad `highLevelCategories` fallback unless you intentionally want any transaction in that category to match.
   - For **broad category credits** (e.g., `$300 Annual Travel Credit`), combine `merchants` and `highLevelCategories: ['TRAVEL']`.
   - When `criteria` has no positive filters (`merchants`, `highLevelCategories`, `descriptionKeywords`), it matches all non-excluded transactions (ideal for `spend_threshold` and `signup_bonus`).

### 3. Register in `lib/benefits/config.ts`

1. If you created a new bank file (`lib/benefits/cards/<bank>.ts`), import `<BANK>_CARD_CONFIGS` in `lib/benefits/config.ts` and spread it into `PRODUCTION_CARD_CONFIGS`.
2. If the card has a known canonical Plaid `officialName`, add it to `OFFICIAL_NAME_TO_CARD_ID_MAP`.

### 4. Add Tests & Verify

1. Add tests in `lib/benefits/config.test.ts` verifying:
   - `matchCardConfig(name, officialName)` resolves to the new `card.id` and `shortName`.
   - All expected `BenefitRule` entries exist with expected `limit`, `period`, `type`, and `creditType`.
   - `transactionMatchesCriteria` matches qualifying transactions and rejects non-qualifying / payment transactions.
2. Run validation:
   ```bash
   npm test -- --run lib/benefits/config.test.ts
   npx tsc --noEmit
   ```
   The existing invariant test suite in `lib/benefits/config.test.ts` automatically verifies unique card IDs, unique benefit IDs across all cards, positive limits, and valid `matchNames`.
