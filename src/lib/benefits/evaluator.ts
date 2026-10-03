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

export interface PreviousPeriodWindow {
  periodStart: Date;
  periodEnd: Date;
  periodLabel: string;
}

/**
 * Calculates historical / previous periodic windows for a benefit rule that have already ended.
 */
export function calculatePreviousPeriodWindows(
  rule: BenefitRule,
  accountEffectiveStart: Date,
  referenceDate: Date = new Date()
): PreviousPeriodWindow[] {
  const windows: PreviousPeriodWindow[] = [];
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth(); // 0-11

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  if (rule.period === "monthly") {
    // Check up to 12 past months
    for (let offset = 1; offset <= 12; offset++) {
      const pDate = new Date(Date.UTC(refYear, refMonth - offset, 1, 0, 0, 0, 0));
      const periodStart = new Date(Date.UTC(pDate.getUTCFullYear(), pDate.getUTCMonth(), 1, 0, 0, 0, 0));
      const nextMonth = new Date(Date.UTC(pDate.getUTCFullYear(), pDate.getUTCMonth() + 1, 1, 0, 0, 0, 0));
      const periodEnd = new Date(nextMonth.getTime() - 1);

      // If this period ended before the account started, we stop
      if (periodEnd.getTime() < accountEffectiveStart.getTime()) {
        break;
      }

      const periodLabel = `${monthNames[periodStart.getUTCMonth()]} ${periodStart.getUTCFullYear()}`;
      windows.push({ periodStart, periodEnd, periodLabel });
    }
    return windows;
  }

  if (rule.period === "quarterly") {
    const currentQ = Math.floor(refMonth / 3);
    for (let offset = 1; offset <= 4; offset++) {
      const qStartMonth = (currentQ - offset) * 3;
      const pDate = new Date(Date.UTC(refYear, qStartMonth, 1, 0, 0, 0, 0));
      const periodStart = new Date(Date.UTC(pDate.getUTCFullYear(), pDate.getUTCMonth(), 1, 0, 0, 0, 0));
      const nextQ = new Date(Date.UTC(pDate.getUTCFullYear(), pDate.getUTCMonth() + 3, 1, 0, 0, 0, 0));
      const periodEnd = new Date(nextQ.getTime() - 1);

      if (periodEnd.getTime() < accountEffectiveStart.getTime()) {
        break;
      }

      const qNum = Math.floor(periodStart.getUTCMonth() / 3) + 1;
      const periodLabel = `Q${qNum} ${periodStart.getUTCFullYear()}`;
      windows.push({ periodStart, periodEnd, periodLabel });
    }
    return windows;
  }

  if (rule.period === "semiannually") {
    const currentH = refMonth < 6 ? 0 : 1;
    for (let offset = 1; offset <= 3; offset++) {
      const hStartMonth = (currentH - offset) * 6;
      const pDate = new Date(Date.UTC(refYear, hStartMonth, 1, 0, 0, 0, 0));
      const periodStart = new Date(Date.UTC(pDate.getUTCFullYear(), pDate.getUTCMonth(), 1, 0, 0, 0, 0));
      const nextH = new Date(Date.UTC(pDate.getUTCFullYear(), pDate.getUTCMonth() + 6, 1, 0, 0, 0, 0));
      const periodEnd = new Date(nextH.getTime() - 1);

      if (periodEnd.getTime() < accountEffectiveStart.getTime()) {
        break;
      }

      const hNum = periodStart.getUTCMonth() < 6 ? 1 : 2;
      const periodLabel = `H${hNum} ${periodStart.getUTCFullYear()} (${hNum === 1 ? "Jan–Jun" : "Jul–Dec"})`;
      windows.push({ periodStart, periodEnd, periodLabel });
    }
    return windows;
  }

  if (rule.period === "yearly") {
    for (let offset = 1; offset <= 2; offset++) {
      const targetYear = refYear - offset;
      const periodStart = new Date(Date.UTC(targetYear, 0, 1, 0, 0, 0, 0));
      const periodEnd = new Date(Date.UTC(targetYear, 11, 31, 23, 59, 59, 999));

      if (periodEnd.getTime() < accountEffectiveStart.getTime()) {
        break;
      }

      windows.push({ periodStart, periodEnd, periodLabel: `${targetYear}` });
    }
    return windows;
  }

  if (rule.period === "one_time") {
    const days = rule.timeLimitDays || 90;
    const periodStart = new Date(accountEffectiveStart);
    const periodEnd = new Date(periodStart.getTime() + days * 24 * 60 * 60 * 1000);
    // Include if the one_time period has already concluded
    if (periodEnd.getTime() < referenceDate.getTime()) {
      windows.push({ periodStart, periodEnd, periodLabel: "Welcome Offer" });
    }
    return windows;
  }

  return windows;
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

    if (existingState) {
      const isPeriodStillActive =
        now.getTime() >= existingState.periodStart.getTime() &&
        now.getTime() <= existingState.periodEnd.getTime();

      if (rule.period === 'one_time') {
        // Signup bonus does not reset, keep original start and end
        periodStart = existingState.periodStart;
        periodEnd = existingState.periodEnd;
      } else if (isPeriodStillActive) {
        // Same period, continue
        periodStart = existingState.periodStart;
        periodEnd = existingState.periodEnd;
      }
    }

    const startIsoDate = periodStart.toISOString().split('T')[0];
    const endIsoDate = periodEnd.toISOString().split('T')[0];

    // Query candidate transactions within the active period
    const periodTxs = await prisma.transaction.findMany({
      where: {
        accountId: account.id,
        date: {
          gte: startIsoDate,
          lte: endIsoDate,
        },
      },
      orderBy: {
        date: 'asc',
      },
    });

    let totalSpent = 0;
    let maxDate: string | null = null;

    for (const tx of periodTxs) {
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
        totalSpent += tx.amount;
        if (!maxDate || tx.date > maxDate) {
          maxDate = tx.date;
        }
      }
    }

    totalSpent = Math.max(0, totalSpent);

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
      OR: [
        { type: { equals: "credit", mode: "insensitive" } },
        { subtype: { equals: "credit card", mode: "insensitive" } },
      ],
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

  // Also verify transaction date vs last applied transaction date
  for (const bs of benefitStates) {
    if (!bs.lastTransactionDateApplied || latestTransaction.date > bs.lastTransactionDateApplied) {
      return true;
    }
  }

  // Also check if any benefit period has rolled over
  for (const bs of benefitStates) {
    if (now.getTime() > new Date(bs.periodEnd).getTime()) {
      return true;
    }
  }

  return false;
}

/**
 * Checks all supported credit card accounts for a user to see if any need benefit reloading.
 * Always compares the benefit update timestamp to the latest account transaction.
 */
export async function checkUserBenefitsNeedReload(userId: string): Promise<{
  shouldReload: boolean;
  accountsToReload: Array<{ id: string; name: string }>;
}> {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      OR: [
        { type: { equals: "credit", mode: "insensitive" } },
        { subtype: { equals: "credit card", mode: "insensitive" } },
      ],
    },
    include: {
      benefitStates: true,
    },
  });

  const now = new Date();
  const accountsToReload: Array<{ id: string; name: string }> = [];

  for (const acc of accounts) {
    const cardConfig = matchCardConfig(acc.name, acc.officialName);
    if (!cardConfig) continue;

    const latestTx = await prisma.transaction.findFirst({
      where: { accountId: acc.id },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      select: {
        updatedAt: true,
        createdAt: true,
        date: true,
      },
    });

    const needsReload = shouldReloadBenefitsForAccount(
      acc.benefitStates,
      latestTx,
      now
    );

    if (needsReload) {
      accountsToReload.push({ id: acc.id, name: acc.name });
    }
  }

  return {
    shouldReload: accountsToReload.length > 0,
    accountsToReload,
  };
}

/**
 * Checks if benefits should be reloaded and runs evaluation if needed.
 * Always compares the benefit update timestamp to the latest account transaction.
 */
export async function checkAndReloadUserBenefits(userId: string): Promise<{
  checked: boolean;
  reloaded: boolean;
  reloadedAccountIds: string[];
}> {
  const { shouldReload, accountsToReload } = await checkUserBenefitsNeedReload(userId);
  if (shouldReload) {
    await evaluateAllUserBenefits(userId);
    return {
      checked: true,
      reloaded: true,
      reloadedAccountIds: accountsToReload.map((a) => a.id),
    };
  }
  return {
    checked: true,
    reloaded: false,
    reloadedAccountIds: [],
  };
}

/**
 * Loads evaluated card benefits for the dashboard UI, formatted to whole dollars.
 */
export async function getEvaluatedBenefitsDashboard(userId: string): Promise<BenefitsDashboardData> {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      OR: [
        { type: { equals: "credit", mode: "insensitive" } },
        { subtype: { equals: "credit card", mode: "insensitive" } },
      ],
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
  let grandTotalPreviousRealized = 0;
  let grandTotalPreviousTarget = 0;
  let previousCompletedCount = 0;
  let activePerksCount = 0;
  let completedPerksCount = 0;
  let expiringThisMonthCount = 0;
  let latestSyncDate: string | null = null;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  for (const acc of accounts) {
    const cardConfig = matchCardConfig(acc.name, acc.officialName);
    if (!cardConfig) continue;

    // Load transactions for this account for evaluating historical previous periods
    const accountTxs = await prisma.transaction.findMany({
      where: { accountId: acc.id },
      select: {
        date: true,
        amount: true,
        name: true,
        merchantName: true,
        category: true,
        categoryDetailed: true,
      },
      orderBy: { date: "asc" },
    });

    const earliestTxDate = accountTxs.length > 0 ? new Date(`${accountTxs[0].date}T00:00:00Z`) : null;
    const effectiveStartDate = earliestTxDate || acc.createdAt;

    const stateMap = new Map(acc.benefitStates.map((s) => [s.benefitId, s]));
    const evaluatedBenefits: EvaluatedBenefit[] = [];
    const previousBenefits: EvaluatedBenefit[] = [];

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
      const status = isCompleted ? "completed" : isExpired ? "expired" : "active";

      const msRemaining = Math.max(0, window.periodEnd.getTime() - now.getTime());
      const daysRemaining = Math.ceil(msRemaining / (1000 * 60 * 60 * 24));

      // Check if expiring within 30 days and not yet completed
      if (daysRemaining <= 30 && status === "active") {
        expiringThisMonthCount++;
      }

      if (status === "completed") {
        completedPerksCount++;
      } else if (status === "active") {
        activePerksCount++;
      }

      let dailyPaceNeededRounded: number | undefined;
      if (rule.type === "signup_bonus" && status === "active" && daysRemaining > 0) {
        dailyPaceNeededRounded = Math.ceil(remainingAmountRounded / daysRemaining);
      }

      const realizedTowardLimit = Math.min(spentAmountRounded, limitRounded);
      cardRealized += realizedTowardLimit;
      cardLimit += limitRounded;

      let periodLabel: string | undefined;
      if (rule.period === "monthly") {
        periodLabel = `${monthNames[window.periodStart.getUTCMonth()]} ${window.periodStart.getUTCFullYear()}`;
      } else if (rule.period === "quarterly") {
        periodLabel = `Q${Math.floor(window.periodStart.getUTCMonth() / 3) + 1} ${window.periodStart.getUTCFullYear()}`;
      } else if (rule.period === "semiannually") {
        const hNum = window.periodStart.getUTCMonth() < 6 ? 1 : 2;
        periodLabel = `H${hNum} ${window.periodStart.getUTCFullYear()} (${hNum === 1 ? "Jan–Jun" : "Jul–Dec"})`;
      } else if (rule.period === "yearly") {
        periodLabel = `${window.periodStart.getUTCFullYear()}`;
      } else if (rule.period === "one_time") {
        periodLabel = "Welcome Offer";
      }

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
        periodLabel,
        daysRemaining,
        isOneTime: rule.period === "one_time",
        dailyPaceNeededRounded,
        lastTransactionDateApplied: state?.lastTransactionDateApplied || null,
      });

      // --- Calculate Previous / Historical Benefit Cycles ---
      const previousWindows = calculatePreviousPeriodWindows(rule, effectiveStartDate, now);
      for (const pw of previousWindows) {
        const startIso = pw.periodStart.toISOString().split("T")[0];
        const endIso = pw.periodEnd.toISOString().split("T")[0];

        let prevSpentRaw = 0;
        let prevLastTxDate: string | null = null;
        for (const tx of accountTxs) {
          if (tx.date >= startIso && tx.date <= endIso) {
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
              prevSpentRaw += tx.amount;
              if (!prevLastTxDate || tx.date > prevLastTxDate) {
                prevLastTxDate = tx.date;
              }
            }
          }
        }

        const prevSpent = Math.max(0, prevSpentRaw);
        const prevLimitRounded = Math.round(rule.limit);
        const prevSpentRounded = Math.round(prevSpent);
        const prevRemainingRounded = Math.max(0, prevLimitRounded - prevSpentRounded);
        const prevPercentage = Math.min(100, Math.round((prevSpent / rule.limit) * 100));
        const prevIsCompleted = prevSpent >= rule.limit;
        const prevStatus: "completed" | "expired" = prevIsCompleted ? "completed" : "expired";

        previousBenefits.push({
          rule,
          spentAmount: prevSpent,
          spentAmountRounded: prevSpentRounded,
          limitRounded: prevLimitRounded,
          remainingAmountRounded: prevRemainingRounded,
          percentage: prevPercentage,
          status: prevStatus,
          periodStart: pw.periodStart.toISOString(),
          periodEnd: pw.periodEnd.toISOString(),
          periodLabel: pw.periodLabel,
          daysRemaining: 0,
          isOneTime: rule.period === "one_time",
          lastTransactionDateApplied: prevLastTxDate,
        });
      }

      // Check if one_time signup bonus was completed early
      if (rule.period === "one_time") {
        const isAlreadyInPrevious = previousWindows.some((pw) => pw.periodLabel === "Welcome Offer");
        if (!isAlreadyInPrevious && spentRaw >= rule.limit) {
          previousBenefits.push({
            rule,
            spentAmount: spentRaw,
            spentAmountRounded: Math.round(spentRaw),
            limitRounded: Math.round(rule.limit),
            remainingAmountRounded: 0,
            percentage: 100,
            status: "completed",
            periodStart: (state ? state.periodStart : effectiveStartDate).toISOString(),
            periodEnd: (state ? state.periodEnd : now).toISOString(),
            periodLabel: "Welcome Offer",
            daysRemaining: 0,
            isOneTime: true,
            lastTransactionDateApplied: state?.lastTransactionDateApplied || null,
          });
        }
      }
    }

    // Sort previous benefits: most recent periodEnd first, then alphabetical by name
    previousBenefits.sort((a, b) => {
      const timeDiff = new Date(b.periodEnd).getTime() - new Date(a.periodEnd).getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.rule.name.localeCompare(b.rule.name);
    });

    for (const pb of previousBenefits) {
      grandTotalPreviousRealized += Math.min(pb.spentAmountRounded, pb.limitRounded);
      grandTotalPreviousTarget += pb.limitRounded;
      if (pb.status === "completed") {
        previousCompletedCount++;
      }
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
      previousBenefits,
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
    totalPreviousRealizedRounded: grandTotalPreviousRealized,
    totalPreviousTargetRounded: grandTotalPreviousTarget,
    previousCompletedCount,
  };
}
