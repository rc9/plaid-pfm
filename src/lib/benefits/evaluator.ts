import { BenefitRule, BenefitCriteria, EvaluatedBenefit, EvaluatedCardBenefits, BenefitsDashboardData } from './types';
import { matchCardConfig } from './config';
import { prisma } from '@/lib/prisma';
import { getCategoryMeta } from '@/lib/categories';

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

/**
 * Checks whether a single transaction matches the benefit criteria.
 */
export function transactionMatchesCriteria(
  tx: {
    name: string;
    merchantName?: string | null;
    category?: string | null;
    categoryDetailed?: string | null;
    highLevelCategory?: string;
  },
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
    const matched = criteria.highLevelCategories!.some((c) => c.toUpperCase() === cat.toUpperCase());
    if (matched) return true;
  }

  // Match description keywords
  if (hasKeywords) {
    const matched = criteria.descriptionKeywords!.some((k) => lowerName.includes(k.toLowerCase()));
    if (matched) return true;
  }

  return false;
}

/**
 * Incrementally evaluates benefits for a specific account and updates AccountBenefitState in DB.
 */
export async function evaluateAccountBenefits(
  account: {
    id: string;
    name: string;
    officialName: string | null;
    createdAt: Date;
  },
  now: Date = new Date()
): Promise<void> {
  const cardConfig = matchCardConfig(account.name, account.officialName);
  if (!cardConfig || cardConfig.benefits.length === 0) {
    return;
  }

  for (const rule of cardConfig.benefits) {
    let effectiveCreatedAt = account.createdAt;
    if (rule.period === 'one_time') {
      const earliestTx = await prisma.transaction.findFirst({
        where: { accountId: account.id },
        orderBy: { date: 'asc' },
        select: { date: true },
      });
      if (earliestTx?.date) {
        const txDate = new Date(`${earliestTx.date}T00:00:00Z`);
        if (txDate.getTime() < effectiveCreatedAt.getTime()) {
          effectiveCreatedAt = txDate;
        }
      }
    }
    const currentWindow = calculatePeriodWindow(rule, effectiveCreatedAt, now);

    // Fetch existing state
    const existingState = await prisma.accountBenefitState.findUnique({
      where: {
        accountId_benefitId: {
          accountId: account.id,
          benefitId: rule.id,
        },
      },
    });

    let periodStart = currentWindow.periodStart;
    let periodEnd = currentWindow.periodEnd;
    let accumulatedSpend = 0;
    let lastDateCursor: string | null = null;

    if (existingState) {
      const isPeriodStillActive =
        now.getTime() >= existingState.periodStart.getTime() &&
        now.getTime() <= existingState.periodEnd.getTime();

      if (rule.period === 'one_time') {
        // Signup bonus does not reset, keep original start and end
        periodStart = existingState.periodStart;
        periodEnd = existingState.periodEnd;
        accumulatedSpend = existingState.spentAmount;
        lastDateCursor = existingState.lastTransactionDateApplied;
      } else if (isPeriodStillActive) {
        // Same period, continue incrementally
        periodStart = existingState.periodStart;
        periodEnd = existingState.periodEnd;
        accumulatedSpend = existingState.spentAmount;
        lastDateCursor = existingState.lastTransactionDateApplied;
      } else {
        // Periodic window has rolled over (new month/year): reset accumulator and cursor
        accumulatedSpend = 0;
        lastDateCursor = null;
      }
    }

    const startIsoDate = periodStart.toISOString().split('T')[0];
    const endIsoDate = periodEnd.toISOString().split('T')[0];

    // Build incremental date filter
    const dateFilter: any = {
      lte: endIsoDate,
    };
    if (lastDateCursor) {
      dateFilter.gt = lastDateCursor;
    } else {
      dateFilter.gte = startIsoDate;
    }

    // Query candidate transactions
    const newTxs = await prisma.transaction.findMany({
      where: {
        accountId: account.id,
        date: dateFilter,
      },
      orderBy: {
        date: 'asc',
      },
    });

    let newSpend = 0;
    let maxDate = lastDateCursor;

    for (const tx of newTxs) {
      if (tx.date > (maxDate || '')) {
        maxDate = tx.date;
      }

      const highLevelCat = getCategoryMeta(tx.category || tx.categoryDetailed).highLevelCategory;
      const matches = transactionMatchesCriteria(
        {
          name: tx.name,
          merchantName: tx.merchantName,
          category: tx.category,
          categoryDetailed: tx.categoryDetailed,
          highLevelCategory: highLevelCat,
        },
        rule.criteria
      );

      if (matches) {
        // In Plaid: positive amount = purchase/spend, negative = refund
        newSpend += tx.amount;
      }
    }

    const totalSpent = Math.max(0, accumulatedSpend + newSpend);

    await prisma.accountBenefitState.upsert({
      where: {
        accountId_benefitId: {
          accountId: account.id,
          benefitId: rule.id,
        },
      },
      create: {
        accountId: account.id,
        benefitId: rule.id,
        periodStart,
        periodEnd,
        spentAmount: totalSpent,
        lastTransactionDateApplied: maxDate,
      },
      update: {
        periodStart,
        periodEnd,
        spentAmount: totalSpent,
        lastTransactionDateApplied: maxDate,
      },
    });
  }
}

/**
 * Evaluates benefits for all accounts belonging to a user and persists results.
 */
export async function evaluateAllUserBenefits(userId: string): Promise<void> {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      type: 'credit',
    },
  });

  const now = new Date();
  for (const acc of accounts) {
    await evaluateAccountBenefits(
      {
        id: acc.id,
        name: acc.name,
        officialName: acc.officialName,
        createdAt: acc.createdAt,
      },
      now
    );
  }
}

/**
 * Loads evaluated card benefits for the dashboard UI, formatted to whole dollars.
 */
export async function getEvaluatedBenefitsDashboard(userId: string): Promise<BenefitsDashboardData> {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      type: 'credit',
    },
    include: {
      benefitStates: true,
    },
    orderBy: {
      name: 'asc',
    },
  });

  const now = new Date();
  const evaluatedCards: EvaluatedCardBenefits[] = [];

  let grandTotalRealized = 0;
  let grandTotalTarget = 0;
  let activePerksCount = 0;
  let completedPerksCount = 0;
  let expiringThisMonthCount = 0;
  let latestSyncDate: string | null = null;

  for (const acc of accounts) {
    const cardConfig = matchCardConfig(acc.name, acc.officialName);
    if (!cardConfig) continue;

    const stateMap = new Map(acc.benefitStates.map((s) => [s.benefitId, s]));
    const evaluatedBenefits: EvaluatedBenefit[] = [];

    let cardRealized = 0;
    let cardLimit = 0;

    for (const rule of cardConfig.benefits) {
      const state = stateMap.get(rule.id);
      const spentRaw = state?.spentAmount ?? 0;
      const window = state
        ? { periodStart: state.periodStart, periodEnd: state.periodEnd }
        : calculatePeriodWindow(rule, acc.createdAt, now);

      if (state?.lastTransactionDateApplied && (!latestSyncDate || state.lastTransactionDateApplied > latestSyncDate)) {
        latestSyncDate = state.lastTransactionDateApplied;
      }

      // Round to whole dollars to save room
      const limitRounded = Math.round(rule.limit);
      const spentAmountRounded = Math.round(spentRaw);
      const remainingAmountRounded = Math.max(0, limitRounded - spentAmountRounded);
      const percentage = Math.min(100, Math.round((spentRaw / rule.limit) * 100));

      const isCompleted = spentRaw >= rule.limit;
      const isExpired = now.getTime() > window.periodEnd.getTime();
      const status = isCompleted ? 'completed' : isExpired ? 'expired' : 'active';

      const msRemaining = Math.max(0, window.periodEnd.getTime() - now.getTime());
      const daysRemaining = Math.ceil(msRemaining / (1000 * 60 * 60 * 24));

      // Check if expiring within 30 days and not yet completed
      if (daysRemaining <= 30 && status === 'active') {
        expiringThisMonthCount++;
      }

      if (status === 'completed') {
        completedPerksCount++;
      } else if (status === 'active') {
        activePerksCount++;
      }

      let dailyPaceNeededRounded: number | undefined;
      if (rule.type === 'signup_bonus' && status === 'active' && daysRemaining > 0) {
        dailyPaceNeededRounded = Math.ceil(remainingAmountRounded / daysRemaining);
      }

      const realizedTowardLimit = Math.min(spentAmountRounded, limitRounded);
      cardRealized += realizedTowardLimit;
      cardLimit += limitRounded;

      evaluatedBenefits.push({
        rule,
        spentAmount: spentRaw,
        spentAmountRounded,
        limitRounded,
        remainingAmountRounded,
        percentage,
        status,
        periodStart: window.periodStart.toISOString(),
        periodEnd: window.periodEnd.toISOString(),
        daysRemaining,
        isOneTime: rule.period === 'one_time',
        dailyPaceNeededRounded,
        lastTransactionDateApplied: state?.lastTransactionDateApplied || null,
      });
    }

    grandTotalRealized += cardRealized;
    grandTotalTarget += cardLimit;

    evaluatedCards.push({
      account: {
        id: acc.id,
        name: acc.name,
        officialName: acc.officialName,
        mask: acc.mask,
        colorGradient: acc.colorGradient || cardConfig.cardGradient || null,
      },
      cardConfig,
      benefits: evaluatedBenefits,
      totalRealizedRounded: cardRealized,
      totalLimitRounded: cardLimit,
    });
  }

  const realizedPercentage =
    grandTotalTarget > 0 ? Math.min(100, Math.round((grandTotalRealized / grandTotalTarget) * 100)) : 0;

  return {
    totalRealizedRounded: grandTotalRealized,
    totalTargetRounded: grandTotalTarget,
    realizedPercentage,
    activePerksCount,
    completedPerksCount,
    expiringThisMonthCount,
    cards: evaluatedCards,
    lastSyncedAt: latestSyncDate,
  };
}
