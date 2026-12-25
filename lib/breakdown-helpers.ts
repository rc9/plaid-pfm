import { classifyCashflowTransaction, type CashflowTransactionLike } from "@/lib/cashflow";
import { getCategoryMeta } from "@/lib/categories";
import type {
  CashflowBreakdownData,
  CashflowBreakdownPeriodData,
  CategoryBreakdownItem,
  SubcategoryItem,
} from "@/lib/db/types";

export const BREAKDOWN_MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export const BREAKDOWN_MONTH_NAMES_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

export const cleanZero = (n: number): number => (Math.abs(n) < 0.005 ? 0 : n);

/**
 * Formats a human-readable period label matching the backend breakdown response.
 */
export function formatBreakdownPeriodLabel(
  timeframe: "monthly" | "yearly",
  period: string,
  currentYearStr: string = String(new Date().getFullYear())
): string {
  if (timeframe === "yearly") {
    return period === currentYearStr
      ? `${period} Year-to-Date`
      : `${period} Annual Summary`;
  }
  const [yStr, mStr] = period.split("-");
  const mNum = parseInt(mStr, 10);
  const mName = BREAKDOWN_MONTH_NAMES[mNum - 1] || mStr;
  return `${mName} ${yStr}`;
}

export interface AggregatedPeriodBreakdown {
  inflow: number;
  outflow: number;
  net: number;
  savingsRate: number;
  topOutflows: CategoryBreakdownItem[];
  topInflows: CategoryBreakdownItem[];
}

export interface BreakdownTransactionLike extends CashflowTransactionLike {
  date: string;
}

/**
 * Aggregates transactions for a single period into summary cashflow metrics
 * and category/subcategory breakdowns.
 */
export function computePeriodBreakdownFromTransactions(
  transactions: BreakdownTransactionLike[],
  options: {
    isCategoryFiltered: boolean;
    activeCategories: string[];
    filteredCategoryName?: string;
  }
): AggregatedPeriodBreakdown {
  let rawOutflow = 0;
  let rawInflow = 0;
  const outCatMap = new Map<
    string,
    { amount: number; count: number; subcatMap: Map<string, { amount: number; count: number }> }
  >();
  const inCatMap = new Map<string, { amount: number; count: number }>();

  for (const tx of transactions) {
    const classification = classifyCashflowTransaction(tx);
    if (classification === "outflow") {
      const amt = Math.abs(tx.amount);
      rawOutflow += amt;

      const catName = tx.category || "Uncategorized";
      const subName = tx.categoryDetailed || "General";

      let catEntry = outCatMap.get(catName);
      if (!catEntry) {
        catEntry = { amount: 0, count: 0, subcatMap: new Map() };
        outCatMap.set(catName, catEntry);
      }
      catEntry.amount += amt;
      catEntry.count += 1;

      let subEntry = catEntry.subcatMap.get(subName);
      if (!subEntry) {
        subEntry = { amount: 0, count: 0 };
        catEntry.subcatMap.set(subName, subEntry);
      }
      subEntry.amount += amt;
      subEntry.count += 1;
    } else if (classification === "inflow") {
      const amt = Math.abs(tx.amount);
      rawInflow += amt;

      const catName = tx.category || "Income";
      let catEntry = inCatMap.get(catName);
      if (!catEntry) {
        catEntry = { amount: 0, count: 0 };
        inCatMap.set(catName, catEntry);
      }
      catEntry.amount += amt;
      catEntry.count += 1;
    }
  }

  const outflow = cleanZero(Math.round(rawOutflow * 100) / 100);
  const inflow = cleanZero(Math.round(rawInflow * 100) / 100);
  const net = cleanZero(Math.round((inflow - outflow) * 100) / 100);
  const savingsRate = inflow > 0 ? cleanZero(Math.round(((inflow - outflow) / inflow) * 100)) : 0;

  let topOutflows: CategoryBreakdownItem[] = [];
  let topInflows: CategoryBreakdownItem[] = [];

  if (options.isCategoryFiltered && options.activeCategories.length === 1 && options.filteredCategoryName) {
    const catEntry = outCatMap.get(options.filteredCategoryName);
    const subcategories: SubcategoryItem[] = catEntry
      ? Array.from(catEntry.subcatMap.entries())
          .map(([subName, subData]) => {
            const amt = Math.round(subData.amount * 100) / 100;
            const meta = getCategoryMeta(subName);
            return {
              name: subName,
              amount: amt,
              percentage: outflow > 0 ? Math.round((amt / outflow) * 100) : 0,
              count: subData.count,
              highLevelCategory: meta.highLevelCategory,
              icon: meta.icon,
            };
          })
          .sort((a, b) => b.amount - a.amount)
      : [];

    const parentMeta = getCategoryMeta(options.filteredCategoryName);
    topOutflows = [
      {
        category: options.filteredCategoryName,
        amount: outflow,
        percentage: 100,
        count: subcategories.reduce((acc, s) => acc + s.count, 0),
        highLevelCategory: parentMeta.highLevelCategory,
        icon: parentMeta.icon,
        subcategories,
      },
    ];
  } else {
    topOutflows = Array.from(outCatMap.entries())
      .map(([catName, data]) => {
        const amt = Math.round(data.amount * 100) / 100;
        const meta = getCategoryMeta(catName);
        const subcategories: SubcategoryItem[] = Array.from(data.subcatMap.entries())
          .map(([subName, subData]) => {
            const subAmt = Math.round(subData.amount * 100) / 100;
            const subMeta = getCategoryMeta(subName);
            return {
              name: subName,
              amount: subAmt,
              percentage: amt > 0 ? Math.round((subAmt / amt) * 100) : 0,
              count: subData.count,
              highLevelCategory: subMeta.highLevelCategory,
              icon: subMeta.icon,
            };
          })
          .sort((a, b) => b.amount - a.amount);

        return {
          category: catName,
          amount: amt,
          percentage: outflow > 0 ? Math.round((amt / outflow) * 100) : 0,
          count: data.count,
          highLevelCategory: meta.highLevelCategory,
          icon: meta.icon,
          subcategories,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    topInflows = Array.from(inCatMap.entries())
      .map(([catName, data]) => {
        const amt = Math.round(data.amount * 100) / 100;
        const meta = getCategoryMeta(catName);
        return {
          category: catName,
          amount: amt,
          percentage: inflow > 0 ? Math.round((amt / inflow) * 100) : 0,
          count: data.count,
          highLevelCategory: meta.highLevelCategory,
          icon: meta.icon,
          subcategories: [],
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }

  return {
    inflow,
    outflow,
    net,
    savingsRate,
    topOutflows,
    topInflows,
  };
}

/**
 * Builds a canonical client cache key for a breakdown slice.
 */
export function buildBreakdownCacheKey(
  timeframe: "monthly" | "yearly",
  period: string,
  accountIds: string[] = [],
  categories: string[] = []
): string {
  const accKey = [...accountIds].filter((a) => a && a !== "all").sort().join(",");
  const catKey = [...categories].filter((c) => c && c !== "all").sort().join(",");
  return `${timeframe}:${period}:${accKey}:${catKey}`;
}

/**
 * Materializes a CashflowBreakdownData response into a clean period-keyed map
 * without duplicating the nested `periodBreakdowns` object inside each entry.
 */
export function extractPeriodBreakdowns(
  response: CashflowBreakdownData
): Record<string, CashflowBreakdownData> {
  const { periodBreakdowns, ...base } = response;
  const result: Record<string, CashflowBreakdownData> = {};

  if (periodBreakdowns) {
    for (const [period, periodData] of Object.entries(periodBreakdowns)) {
      result[period] = materializePeriodBreakdown(base, periodData);
    }
  }

  if (base.selectedPeriod) {
    result[base.selectedPeriod] = base;
  }

  return result;
}

function materializePeriodBreakdown(
  base: Omit<CashflowBreakdownData, "periodBreakdowns">,
  periodData: CashflowBreakdownPeriodData
): CashflowBreakdownData {
  return {
    ...base,
    selectedPeriod: periodData.selectedPeriod,
    periodLabel: periodData.periodLabel,
    inflow: periodData.inflow,
    outflow: periodData.outflow,
    net: periodData.net,
    savingsRate: periodData.savingsRate,
    categoryShareOfTotal: periodData.categoryShareOfTotal,
    monthlyAverageOutflow: periodData.monthlyAverageOutflow,
    yoyPaceChangePercent: periodData.yoyPaceChangePercent,
    topOutflows: periodData.topOutflows,
    topInflows: periodData.topInflows,
  };
}
