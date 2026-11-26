import { BenefitRule, BenefitCriteria } from './types';
import { getCategoryMeta } from '@/lib/categories';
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

  if (rule.period === 'monthly') {
    const periodStart = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
    const nextMonth = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
    const periodEnd = new Date(nextMonth.getTime() - 1);
    return { periodStart, periodEnd };
  }

  if (rule.period === 'quarterly') {
    const qMonth = Math.floor(month / 3) * 3;
    const periodStart = new Date(Date.UTC(year, qMonth, 1, 0, 0, 0, 0));
    const nextQuarter = new Date(Date.UTC(year, qMonth + 3, 1, 0, 0, 0, 0));
    const periodEnd = new Date(nextQuarter.getTime() - 1);
    return { periodStart, periodEnd };
  }

  if (rule.period === 'semiannually') {
    const sMonth = month < 6 ? 0 : 6;
    const periodStart = new Date(Date.UTC(year, sMonth, 1, 0, 0, 0, 0));
    const nextHalf = new Date(Date.UTC(year, sMonth + 6, 1, 0, 0, 0, 0));
    const periodEnd = new Date(nextHalf.getTime() - 1);
    return { periodStart, periodEnd };
  }

  if (rule.period === 'yearly') {
    const periodStart = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    return { periodStart, periodEnd };
  }

  // rule.period === 'one_time' (Signup bonus)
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

  if (rule.period === "monthly") {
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
  } else if (rule.period === "quarterly") {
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
  } else if (rule.period === "semiannually") {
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
  } else if (rule.period === "yearly") {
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
  } else if (rule.period === "one_time") {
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

  // Match high-level category
  if (hasCategories) {
    const cat = tx.highLevelCategory || getCategoryMeta(tx.category || tx.categoryDetailed).highLevelCategory;
    const rawCat = (tx.category || '').toUpperCase();
    const rawDetailed = (tx.categoryDetailed || '').toUpperCase();
    const matched = criteria.highLevelCategories!.some((c) => {
      const upperC = c.toUpperCase();
      if (
        upperC === cat.toUpperCase() ||
        upperC === rawCat ||
        rawDetailed === upperC ||
        rawDetailed.startsWith(`${upperC}_`)
      ) {
        return true;
      }
      const criteriaMeta = getCategoryMeta(c);
      return criteriaMeta.id !== 'general' && criteriaMeta.highLevelCategory.toUpperCase() === cat.toUpperCase();
    });
    if (matched) return true;
  }

  // Match description keywords
  if (hasKeywords) {
    const matched = criteria.descriptionKeywords!.some((k) => lowerName.includes(k.toLowerCase()));
    if (matched) return true;
  }

  return false;
}

export interface BenefitStateTimestamp {
  updatedAt: Date | string;
  lastTransactionDateApplied?: string | null;
  periodEnd: Date | string;
}

export interface LatestTransactionTimestamp {
  updatedAt: Date | string;
  createdAt?: Date | string;
  date: string;
}

/**
 * Determines whether benefits for an account should be reloaded.
 * Always compares the benefit update timestamp to the latest account transaction,
 * and checks transaction dates and active period expirations.
 */
export function shouldReloadBenefitsForAccount(
  benefitStates: BenefitStateTimestamp[],
  latestTransaction: LatestTransactionTimestamp | null,
  now: Date = new Date()
): boolean {
  if (!latestTransaction) {
    if (benefitStates.length > 0) {
      return benefitStates.some((bs) => now.getTime() > new Date(bs.periodEnd).getTime());
    }
    return false;
  }

  if (benefitStates.length === 0) {
    return true;
  }

  const latestBenefitUpdatedAtMs = Math.max(
    ...benefitStates.map((b) => new Date(b.updatedAt).getTime())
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

  // Also check if any benefit period has rolled over
  for (const bs of benefitStates) {
    if (now.getTime() > new Date(bs.periodEnd).getTime()) {
      return true;
    }
  }

  return false;
}

// Re-export orchestration service functions from service layer
export const evaluateAccountBenefits = (
  account: { id: string; name: string; officialName?: string | null; type?: string | null; subtype?: string | null; createdAt: Date | string },
  now?: Date
) => benefitsService.evaluateAccountBenefits(account, now);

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
