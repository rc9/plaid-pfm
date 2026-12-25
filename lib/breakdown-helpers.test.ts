import { describe, it, expect } from "vitest";
import {
  buildBreakdownCacheKey,
  computePeriodBreakdownFromTransactions,
  extractPeriodBreakdowns,
  formatBreakdownPeriodLabel,
} from "./breakdown-helpers";
import type { CashflowBreakdownData } from "./db/types";

describe("breakdown-helpers", () => {
  it("formats monthly and yearly period labels", () => {
    expect(formatBreakdownPeriodLabel("monthly", "2026-09", "2026")).toBe("September 2026");
    expect(formatBreakdownPeriodLabel("monthly", "2025-01", "2026")).toBe("January 2025");
    expect(formatBreakdownPeriodLabel("yearly", "2026", "2026")).toBe("2026 Year-to-Date");
    expect(formatBreakdownPeriodLabel("yearly", "2025", "2026")).toBe("2025 Annual Summary");
  });

  it("builds canonical cache keys independent of filter order", () => {
    expect(buildBreakdownCacheKey("monthly", "2026-10", [], [])).toBe("monthly:2026-10::");
    expect(
      buildBreakdownCacheKey("monthly", "2026-10", ["acc_2", "acc_1", "all"], ["Travel", "Food"])
    ).toBe(
      buildBreakdownCacheKey("monthly", "2026-10", ["acc_1", "acc_2"], ["Food", "Travel"])
    );
  });

  it("aggregates inflows, outflows, subcategories, and excludes transfers", () => {
    const result = computePeriodBreakdownFromTransactions(
      [
        {
          date: "2026-10-02",
          name: "Whole Foods",
          amount: 120,
          category: "Food",
          categoryDetailed: "Groceries",
        },
        {
          date: "2026-10-05",
          name: "Blue Bottle",
          amount: 30,
          category: "Food",
          categoryDetailed: "Coffee",
        },
        {
          date: "2026-10-10",
          name: "Payroll",
          amount: -2000,
          category: "Income",
          categoryDetailed: "Salary",
        },
        {
          date: "2026-10-11",
          name: "Online transfer to Ally Bank CHK",
          amount: 500,
          category: "Transfer",
          categoryDetailed: "transfer_out_account_transfer",
        },
      ],
      {
        isCategoryFiltered: false,
        activeCategories: [],
      }
    );

    expect(result.outflow).toBe(150);
    expect(result.inflow).toBe(2000);
    expect(result.net).toBe(1850);
    expect(result.savingsRate).toBe(93);
    expect(result.topOutflows).toHaveLength(1);
    expect(result.topOutflows[0].category).toBe("Food");
    expect(result.topOutflows[0].amount).toBe(150);
    expect(result.topOutflows[0].subcategories).toHaveLength(2);
    expect(result.topOutflows[0].subcategories[0].name).toBe("Groceries");
    expect(result.topOutflows[0].subcategories[0].percentage).toBe(80);
    expect(result.topInflows).toHaveLength(1);
    expect(result.topInflows[0].category).toBe("Income");
  });

  it("extracts single-category subcategory breakdown when category-filtered", () => {
    const result = computePeriodBreakdownFromTransactions(
      [
        {
          date: "2026-10-02",
          name: "Whole Foods",
          amount: 80,
          category: "Food",
          categoryDetailed: "Groceries",
        },
        {
          date: "2026-10-05",
          name: "Blue Bottle",
          amount: 20,
          category: "Food",
          categoryDetailed: "Coffee",
        },
      ],
      {
        isCategoryFiltered: true,
        activeCategories: ["Food"],
        filteredCategoryName: "Food",
      }
    );

    expect(result.topOutflows).toHaveLength(1);
    expect(result.topOutflows[0].percentage).toBe(100);
    expect(result.topOutflows[0].count).toBe(2);
    expect(result.topOutflows[0].subcategories[0].amount).toBe(80);
    expect(result.topInflows).toHaveLength(0);
  });

  it("materializes periodBreakdowns without nesting periodBreakdowns in entries", () => {
    const response: CashflowBreakdownData = {
      timeframe: "monthly",
      selectedPeriod: "2026-10",
      periodLabel: "October 2026",
      availableMonths: ["2026-10", "2026-09"],
      availableYears: ["2026"],
      inflow: 5000,
      outflow: 2000,
      net: 3000,
      savingsRate: 60,
      isCategoryFiltered: false,
      comparisonMonths: [],
      topOutflows: [],
      topInflows: [],
      accounts: [],
      allCategories: ["Food"],
      periodBreakdowns: {
        "2026-10": {
          selectedPeriod: "2026-10",
          periodLabel: "October 2026",
          inflow: 5000,
          outflow: 2000,
          net: 3000,
          savingsRate: 60,
          topOutflows: [],
          topInflows: [],
        },
        "2026-09": {
          selectedPeriod: "2026-09",
          periodLabel: "September 2026",
          inflow: 4000,
          outflow: 1500,
          net: 2500,
          savingsRate: 63,
          topOutflows: [],
          topInflows: [],
        },
      },
    };

    const map = extractPeriodBreakdowns(response);

    expect(Object.keys(map).sort()).toEqual(["2026-09", "2026-10"]);
    expect(map["2026-09"].periodLabel).toBe("September 2026");
    expect(map["2026-09"].inflow).toBe(4000);
    expect(map["2026-09"].allCategories).toEqual(["Food"]);
    expect("periodBreakdowns" in map["2026-09"]).toBe(false);
    expect("periodBreakdowns" in map["2026-10"]).toBe(false);
  });
});
