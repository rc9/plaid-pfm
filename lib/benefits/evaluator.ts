import { BenefitRule, BenefitCriteria } from './types';
import {
  BenefitPeriod,
  BenefitStatus,
  TERMINAL_BENEFIT_STATUSES,
} from './constants';
import { categoryMatchesTarget, getCategoryMeta } from '@/lib/categories';
import {
  BenefitsService,
  benefitsService,
  ensureMissingUserBenefitStates,
  checkAndReloadUserBenefits,
  checkUserBenefitsNeedReload,
  evaluateAllUserBenefits,
  evaluateAndSaveUserBenefits,
  getEvaluatedBenefitsDashboard,
} from '@/domains/benefits/services/BenefitsService';

export interface DateWindow {
  periodStart: Date;
  periodEnd: Date;
}

/**
 * Calculates start and end dates for a benefit rule's periodic window.
 */
export function calculatePeriodWindow(
  rule: BenefitRule,
  accountCreatedAt?: Date | string | null,
  referenceDate: Date = new Date()
): DateWindow {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth(); // 0-11

  if (rule.period === BenefitPeriod.MONTHLY) {
    const periodStart = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
    const nextMonth = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
    const periodEnd = new Date(nextMonth.getTime() - 1);
    return { periodStart, periodEnd };
  }

  if (rule.period === BenefitPeriod.QUARTERLY) {
    const qMonth = Math.floor(month / 3) * 3;
    const periodStart = new Date(Date.UTC(year, qMonth, 1, 0, 0, 0, 0));
    const nextQuarter = new Date(Date.UTC(year, qMonth + 3, 1, 0, 0, 0, 0));
    const periodEnd = new Date(nextQuarter.getTime() - 1);
    return { periodStart, periodEnd };
  }

  if (rule.period === BenefitPeriod.SEMIANNUALLY) {
    const sMonth = month < 6 ? 0 : 6;
    const periodStart = new Date(Date.UTC(year, sMonth, 1, 0, 0, 0, 0));
    const nextHalf = new Date(Date.UTC(year, sMonth + 6, 1, 0, 0, 0, 0));
    const periodEnd = new Date(nextHalf.getTime() - 1);
    return { periodStart, periodEnd };
  }

  if (rule.period === BenefitPeriod.YEARLY) {
    const periodStart = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    return { periodStart, periodEnd };
  }

  // rule.period === BenefitPeriod.ONE_TIME (Signup bonus or fixed-end one-time credit)
  if (rule.endDate) {
    const periodStart = accountCreatedAt
      ? new Date(accountCreatedAt)
      : new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const periodEnd = new Date(`${rule.endDate}T23:59:59.999Z`);
    return { periodStart, periodEnd };
  }

  const days = rule.timeLimitDays || 90;
  const periodStart = accountCreatedAt
    ? new Date(accountCreatedAt)
    : new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const periodEnd = new Date(periodStart.getTime() + days * 24 * 60 * 60 * 1000);
  return { periodStart, periodEnd };
}

export interface PreviousPeriodWindow {
  periodStart: Date;
  periodEnd: Date;
  periodLabel: string;
}

/**
 * Calculates historical previous period windows between the account's effective start date and now.
 * Windows are returned in reverse-chronological order (most recent past window first).
 */
export function calculatePreviousPeriodWindows(
  rule: BenefitRule,
  accountCreatedAt?: Date | string | null,
  referenceDate: Date = new Date()
): PreviousPeriodWindow[] {
  const now = referenceDate;
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const currentWindow = calculatePeriodWindow(rule, accountCreatedAt, now);

  const startBound = accountCreatedAt ? new Date(accountCreatedAt) : new Date(Date.UTC(year - 1, 0, 1));
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const windows: PreviousPeriodWindow[] = [];

  if (rule.period === BenefitPeriod.MONTHLY) {
    // Generate up to 12 previous months
    for (let i = 1; i <= 12; i++) {
      const prevDate = new Date(Date.UTC(year, month - i, 1));
      const pYear = prevDate.getUTCFullYear();
      const pMonth = prevDate.getUTCMonth();
      const pStart = new Date(Date.UTC(pYear, pMonth, 1, 0, 0, 0, 0));
      const pNext = new Date(Date.UTC(pYear, pMonth + 1, 1, 0, 0, 0, 0));
      const pEnd = new Date(pNext.getTime() - 1);

      if (pEnd.getTime() < startBound.getTime()) break;
      if (pStart.getTime() >= currentWindow.periodStart.getTime()) continue;

      windows.push({
        periodStart: pStart,
        periodEnd: pEnd,
        periodLabel: `${monthNames[pMonth]} ${pYear}`,
      });
    }
  } else if (rule.period === BenefitPeriod.QUARTERLY) {
    // Up to 4 previous quarters
    const currentQ = Math.floor(month / 3);
    for (let i = 1; i <= 4; i++) {
      const targetMonthOffset = (currentQ - i) * 3;
      const targetDate = new Date(Date.UTC(year, targetMonthOffset, 1));
      const tYear = targetDate.getUTCFullYear();
      const tMonth = targetDate.getUTCMonth();
      const pStart = new Date(Date.UTC(tYear, tMonth, 1, 0, 0, 0, 0));
      const pNext = new Date(Date.UTC(tYear, tMonth + 3, 1, 0, 0, 0, 0));
      const pEnd = new Date(pNext.getTime() - 1);

      if (pEnd.getTime() < startBound.getTime()) break;
      if (pStart.getTime() >= currentWindow.periodStart.getTime()) continue;

      const qNum = Math.floor(tMonth / 3) + 1;
      windows.push({
        periodStart: pStart,
        periodEnd: pEnd,
        periodLabel: `Q${qNum} ${tYear}`,
      });
    }
  } else if (rule.period === BenefitPeriod.SEMIANNUALLY) {
    // Up to 2 previous halves
    const currentHalf = month < 6 ? 0 : 1;
    for (let i = 1; i <= 2; i++) {
      const targetMonthOffset = (currentHalf - i) * 6;
      const targetDate = new Date(Date.UTC(year, targetMonthOffset, 1));
      const tYear = targetDate.getUTCFullYear();
      const tMonth = targetDate.getUTCMonth();
      const pStart = new Date(Date.UTC(tYear, tMonth, 1, 0, 0, 0, 0));
      const pNext = new Date(Date.UTC(tYear, tMonth + 6, 1, 0, 0, 0, 0));
      const pEnd = new Date(pNext.getTime() - 1);

      if (pEnd.getTime() < startBound.getTime()) break;
      if (pStart.getTime() >= currentWindow.periodStart.getTime()) continue;

      const hNum = tMonth < 6 ? 1 : 2;
      windows.push({
        periodStart: pStart,
        periodEnd: pEnd,
        periodLabel: `H${hNum} ${tYear} (${hNum === 1 ? "Jan–Jun" : "Jul–Dec"})`,
      });
    }
  } else if (rule.period === BenefitPeriod.YEARLY) {
    // Up to 2 previous years
    for (let i = 1; i <= 2; i++) {
      const pYear = year - i;
      const pStart = new Date(Date.UTC(pYear, 0, 1, 0, 0, 0, 0));
      const pEnd = new Date(Date.UTC(pYear, 11, 31, 23, 59, 59, 999));

      if (pEnd.getTime() < startBound.getTime()) break;
      if (pStart.getTime() >= currentWindow.periodStart.getTime()) continue;

      windows.push({
        periodStart: pStart,
        periodEnd: pEnd,
        periodLabel: `${pYear}`,
      });
    }
  } else if (rule.period === BenefitPeriod.ONE_TIME) {
    // For welcome offers, if expired or completed in the past, add historical record
    if (now.getTime() > currentWindow.periodEnd.getTime()) {
      windows.push({
        periodStart: currentWindow.periodStart,
        periodEnd: currentWindow.periodEnd,
        periodLabel: "Welcome Offer",
      });
    }
  }

  return windows;
}

export interface TransactionMetadata {
  name: string;
  merchantName?: string | null;
  category?: string | null;
  categoryDetailed?: string | null;
  highLevelCategory?: string;
}

/**
 * Checks if a transaction matches a benefit rule's criteria.
 */
export function transactionMatchesCriteria(
  tx: TransactionMetadata,
  criteria: BenefitCriteria
): boolean {
  // Check exclusions first (e.g. credit card payments, account transfers)
  if (criteria.excludeDetailedCategories && criteria.excludeDetailedCategories.length > 0) {
    const detailed = (tx.categoryDetailed || '').toUpperCase();
    for (const excl of criteria.excludeDetailedCategories) {
      if (detailed.includes(excl.toUpperCase())) {
        return false;
      }
    }
  }

  // Also exclude common payment keywords from spend thresholds
  const lowerName = tx.name.toLowerCase();
  if (
    lowerName.includes('payment - thank you') ||
    lowerName.includes('autopay payment') ||
    lowerName.includes('credit card payment')
  ) {
    return false;
  }

  // If requireDoorDashContextWhenNonFood is set, verify DoorDash context if the category is not food & drink
  if (criteria.requireDoorDashContextWhenNonFood) {
    const rawCat = (tx.category || tx.categoryDetailed || '').toUpperCase();
    const highLevel = (tx.highLevelCategory || getCategoryMeta(tx.category || tx.categoryDetailed).highLevelCategory || '').toUpperCase();
    const isFoodAndDrink =
      rawCat.includes('FOOD_AND_DRINK') ||
      rawCat.includes('FOOD AND DRINK') ||
      highLevel.includes('FOOD') ||
      highLevel.includes('DINING');

    if (!isFoodAndDrink) {
      const merchantLower = (tx.merchantName || '').toLowerCase();
      const hasDoorDashContext =
        lowerName.includes('doordash') ||
        lowerName.includes('door dash') ||
        lowerName.includes('caviar') ||
        merchantLower.includes('doordash') ||
        merchantLower.includes('door dash') ||
        merchantLower.includes('caviar');

      if (!hasDoorDashContext) {
        return false;
      }
    }
  }

  const hasMerchants = Boolean(criteria.merchants && criteria.merchants.length > 0);
  const hasCategories = Boolean(criteria.highLevelCategories && criteria.highLevelCategories.length > 0);
  const hasKeywords = Boolean(criteria.descriptionKeywords && criteria.descriptionKeywords.length > 0);

  // If no positive filters defined, matches all non-excluded transactions (general spend threshold)
  if (!hasMerchants && !hasCategories && !hasKeywords) {
    return true;
  }

  const merchantLower = (tx.merchantName || '').toLowerCase();

  // Match merchant
  if (hasMerchants) {
    const matched = criteria.merchants!.some((m) => {
      const ml = m.toLowerCase();
      return merchantLower.includes(ml) || lowerName.includes(ml);
    });
    if (matched) return true;
  }

  // Match high-level category using Plaid PFC prefixes and category keywords only
  if (hasCategories) {
    const matched = criteria.highLevelCategories!.some(
      (c) =>
        categoryMatchesTarget(tx.category, c) ||
        categoryMatchesTarget(tx.categoryDetailed, c)
    );
    if (matched) return true;
  }

  // Match description keywords
  if (hasKeywords) {
    const matched = criteria.descriptionKeywords!.some((k) => lowerName.includes(k.toLowerCase()));
    if (matched) return true;
  }

  return false;
}

export const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Plaid Trial and limited institution connections often return only ~2-3 months (~60-90 days)
 * of transaction history. If an account already has >= 60 days of transactions predating
 * link time, treat one-time welcome offers as pre-existing / ineligible.
 */
export const PRELINK_HISTORY_INELIGIBLE_DAYS = 60;
const EARLY_PAYMENT_WINDOW_DAYS = 25;
const EARLY_PAYMENT_MIN_AMOUNT = 25;

const WELCOME_PAYMENT_KEYWORDS =
  /\b(?:autopay|auto-pay|automatic\s+payment|payment\s*-\s*thank(?:\s*you)?|payment\s+thank\s+you|thank\s+you\s+for\s+your\s+payment|credit\s*card\s+(?:epay|payment|autopay)|card\s+payment|epay(?:\s+to|\s+payment)?|e-payment|online\s+payment\s*-\s*thank|mobile\s+payment\s*-\s*thank|payment\s+received\s*-\s*thank|payment\s+received|bill\s+payment)\b/i;

/**
 * Identifies actual credit card bill payment transactions (excluding statement credits/rebates).
 */
export function isCreditCardPaymentTransaction(tx: {
  name?: string | null;
  merchantName?: string | null;
  category?: string | null;
  categoryDetailed?: string | null;
}): boolean {
  const name = tx.name || "";
  const merchant = tx.merchantName || "";
  const category = (tx.category || "").toUpperCase();
  const categoryDetailed = (tx.categoryDetailed || "").toUpperCase();

  if (
    categoryDetailed.includes("LOAN_PAYMENTS_CREDIT_CARD_PAYMENT") ||
    categoryDetailed.includes("LOAN_PAYMENTS") ||
    category.includes("LOAN_PAYMENTS")
  ) {
    return true;
  }

  return WELCOME_PAYMENT_KEYWORDS.test(name) || WELCOME_PAYMENT_KEYWORDS.test(merchant);
}

export interface WelcomeOfferEligibilityInput {
  rule: BenefitRule;
  accountCreatedAt: Date | string;
  lastPaymentDate?: string | null;
  transactions: Array<{
    date: string;
    amount: number;
    name?: string | null;
    merchantName?: string | null;
    category?: string | null;
    categoryDetailed?: string | null;
  }>;
  now?: Date;
}

export type WelcomeOfferIneligibilityReason =
  | "eligible"
  | "window_elapsed"
  | "prelink_history_depth"
  | "liability_payment_predates_history"
  | "multiple_prelink_payment_cycles"
  | "early_payment_predates_history";

export interface WelcomeOfferEligibilityResult {
  eligible: boolean;
  reason: WelcomeOfferIneligibilityReason;
  effectiveStartDate: Date;
  periodEnd: Date;
}

/**
 * Evaluates whether a one-time welcome offer is still eligible for an account,
 * accounting for Plaid Trial's limited (2-3 month) transaction history via pre-link depth,
 * liability last_payment_date, and billing cycle payment heuristics.
 */
export function evaluateWelcomeOfferEligibility({
  rule,
  accountCreatedAt,
  lastPaymentDate,
  transactions,
  now = new Date(),
}: WelcomeOfferEligibilityInput): WelcomeOfferEligibilityResult {
  const createdAtDate =
    accountCreatedAt instanceof Date ? accountCreatedAt : new Date(accountCreatedAt);
  const createdAtIso = createdAtDate.toISOString().split("T")[0];

  const sortedTxs = [...transactions].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    const aIsPay = isCreditCardPaymentTransaction(a) ? 1 : 0;
    const bIsPay = isCreditCardPaymentTransaction(b) ? 1 : 0;
    return aIsPay - bIsPay;
  });

  const earliestTxIso = sortedTxs.length > 0 ? sortedTxs[0].date : null;
  const earliestTxDate = earliestTxIso ? new Date(`${earliestTxIso}T00:00:00Z`) : null;
  const effectiveStartDate =
    earliestTxDate && earliestTxDate.getTime() < createdAtDate.getTime()
      ? earliestTxDate
      : createdAtDate;

  const days = rule.timeLimitDays || 90;
  const periodEnd = new Date(effectiveStartDate.getTime() + days * DAY_MS);

  if (now.getTime() > periodEnd.getTime()) {
    return {
      eligible: false,
      reason: "window_elapsed",
      effectiveStartDate,
      periodEnd,
    };
  }

  if (earliestTxDate) {
    const preLinkHistoryDays = (createdAtDate.getTime() - earliestTxDate.getTime()) / DAY_MS;
    if (preLinkHistoryDays >= PRELINK_HISTORY_INELIGIBLE_DAYS) {
      return {
        eligible: false,
        reason: "prelink_history_depth",
        effectiveStartDate,
        periodEnd,
      };
    }

    if (
      lastPaymentDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(lastPaymentDate) &&
      earliestTxIso &&
      lastPaymentDate < earliestTxIso
    ) {
      return {
        eligible: false,
        reason: "liability_payment_predates_history",
        effectiveStartDate,
        periodEnd,
      };
    }

    const preLinkPaymentMonths = new Set<string>();
    let cumulativeSpendBeforePayment = 0;

    for (const tx of sortedTxs) {
      const isPayment = isCreditCardPaymentTransaction(tx);
      if (isPayment) {
        if (tx.date <= createdAtIso) {
          preLinkPaymentMonths.add(tx.date.slice(0, 7));

          const txDateMs = new Date(`${tx.date}T00:00:00Z`).getTime();
          const daysSinceEarliest = (txDateMs - earliestTxDate.getTime()) / DAY_MS;
          const paymentAmount = Math.abs(tx.amount);

          if (
            daysSinceEarliest <= EARLY_PAYMENT_WINDOW_DAYS &&
            paymentAmount >= EARLY_PAYMENT_MIN_AMOUNT &&
            cumulativeSpendBeforePayment < paymentAmount * 0.5
          ) {
            return {
              eligible: false,
              reason: "early_payment_predates_history",
              effectiveStartDate,
              periodEnd,
            };
          }
        }
      } else if (tx.amount > 0) {
        cumulativeSpendBeforePayment += tx.amount;
      }
    }

    if (preLinkPaymentMonths.size >= 2) {
      return {
        eligible: false,
        reason: "multiple_prelink_payment_cycles",
        effectiveStartDate,
        periodEnd,
      };
    }
  }

  return {
    eligible: true,
    reason: "eligible",
    effectiveStartDate,
    periodEnd,
  };
}

export interface BenefitStateTimestamp {
  updatedAt: Date | string;
  lastTransactionDateApplied?: string | null;
  periodEnd: Date | string;
  status?: BenefitStatus | string | null;
  isOneTime?: boolean;
}

export interface LatestTransactionTimestamp {
  updatedAt: Date | string;
  createdAt?: Date | string;
  date: string;
}

function isTerminalBenefitState(bs: BenefitStateTimestamp): boolean {
  if (bs.status === BenefitStatus.INELIGIBLE) return true;
  if (bs.isOneTime && bs.status && TERMINAL_BENEFIT_STATUSES.has(bs.status as BenefitStatus)) {
    return true;
  }
  return false;
}

/**
 * Determines whether benefits for an account should be reloaded.
 * Terminal states (ineligible or finalized one-time offers) are skipped so they are
 * never recalculated on subsequent syncs or loads.
 */
export function shouldReloadBenefitsForAccount(
  benefitStates: BenefitStateTimestamp[],
  latestTransaction: LatestTransactionTimestamp | null,
  now: Date = new Date()
): boolean {
  if (benefitStates.length === 0) {
    return Boolean(latestTransaction);
  }

  const nonTerminalStates = benefitStates.filter((bs) => !isTerminalBenefitState(bs));
  if (nonTerminalStates.length === 0) {
    return false;
  }

  if (!latestTransaction) {
    return nonTerminalStates.some((bs) => now.getTime() > new Date(bs.periodEnd).getTime());
  }

  const latestBenefitUpdatedAtMs = Math.max(
    ...nonTerminalStates.map((b) => new Date(b.updatedAt).getTime())
  );
  const latestTxUpdatedAtMs = new Date(latestTransaction.updatedAt).getTime();
  const latestTxCreatedAtMs = latestTransaction.createdAt
    ? new Date(latestTransaction.createdAt).getTime()
    : 0;
  const latestTxTimestampMs = Math.max(latestTxUpdatedAtMs, latestTxCreatedAtMs);

  // Always compare the benefit update timestamp to the latest account transaction
  if (latestTxTimestampMs > latestBenefitUpdatedAtMs) {
    return true;
  }

  // Also check if any non-terminal benefit period has rolled over
  for (const bs of nonTerminalStates) {
    if (now.getTime() > new Date(bs.periodEnd).getTime()) {
      return true;
    }
  }

  return false;
}

export {
  BenefitsService,
  benefitsService,
  ensureMissingUserBenefitStates,
  checkAndReloadUserBenefits,
  checkUserBenefitsNeedReload,
  evaluateAllUserBenefits,
  evaluateAndSaveUserBenefits,
  getEvaluatedBenefitsDashboard,
};
