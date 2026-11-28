import { describe, it, expect } from "vitest";
import {
  buildStatsQueryParams,
  buildTransactionsQueryParams,
  extractCategories,
  applyAccountTypeFilter,
  applyAccountFilter,
  applyAccountsFilter,
  resetTransactionFilters,
  getAccountDisplayName,
  calculateCreditUtilization,
  computeAccountCategorySummaries,
  DEFAULT_TRANSACTION_FILTERS,
  TransactionFilterState,
} from "./dashboard-helpers";

describe("Dashboard Helpers - buildStatsQueryParams", () => {
  it("returns empty params when all are default or omitted", () => {
    const params1 = buildStatsQueryParams({});
    expect(params1.toString()).toBe("");

    const params2 = buildStatsQueryParams({ accountId: "all", accountType: "all" });
    expect(params2.toString()).toBe("");
  });

  it("sets accountId and accountType when specified", () => {
    const params = buildStatsQueryParams({ accountId: "acc_123", accountType: "credit" });
    expect(params.get("accountId")).toBe("acc_123");
    expect(params.get("accountType")).toBe("credit");
  });

  it("sets date parameters and allTime when specified", () => {
    const params1 = buildStatsQueryParams({ month: "2026-10" });
    expect(params1.get("month")).toBe("2026-10");

    const params2 = buildStatsQueryParams({ startDate: "2026-10-01", endDate: "2026-10-31" });
    expect(params2.get("startDate")).toBe("2026-10-01");
    expect(params2.get("endDate")).toBe("2026-10-31");

    const params3 = buildStatsQueryParams({ allTime: true });
    expect(params3.get("allTime")).toBe("true");
  });
});

describe("Dashboard Helpers - buildTransactionsQueryParams", () => {
  it("handles defaults without empty search or 'all' filters", () => {
    const params = buildTransactionsQueryParams({
      accountId: "all",
      accountType: "all",
      categoryFilter: "all",
      typeFilter: "all",
      searchQuery: "   ",
      sortBy: "date",
      sortOrder: "desc",
      limit: 100,
    });

    expect(params.has("accountId")).toBe(false);
    expect(params.has("accountType")).toBe(false);
    expect(params.has("category")).toBe(false);
    expect(params.has("type")).toBe(false);
    expect(params.has("search")).toBe(false);
    expect(params.get("sortBy")).toBe("date");
    expect(params.get("sortOrder")).toBe("desc");
    expect(params.get("limit")).toBe("100");
  });

  it("includes all active filters correctly", () => {
    const params = buildTransactionsQueryParams({
      accountId: "acc_456",
      accountType: "depository",
      categoryFilter: "Food & Dining",
      typeFilter: "expense",
      searchQuery: "Starbucks",
      sortBy: "amount",
      sortOrder: "asc",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      transactionIds: ["tx_1", "tx_2"],
      limit: 50,
    });

    expect(params.get("accountId")).toBe("acc_456");
    expect(params.get("accountType")).toBe("depository");
    expect(params.get("category")).toBe("Food & Dining");
    expect(params.get("type")).toBe("expense");
    expect(params.get("search")).toBe("Starbucks");
    expect(params.get("sortBy")).toBe("amount");
    expect(params.get("sortOrder")).toBe("asc");
    expect(params.get("startDate")).toBe("2026-10-01");
    expect(params.get("endDate")).toBe("2026-10-31");
    expect(params.get("transactionIds")).toBe("tx_1,tx_2");
    expect(params.get("limit")).toBe("50");
  });
});

describe("Dashboard Helpers - extractCategories", () => {
  it("extracts unique, sorted, non-empty categories", () => {
    const transactions = [
      { category: "Travel" },
      { category: "Food & Drink" },
      { category: "Travel" },
      { category: null },
      { category: "" },
      { category: "   " },
      { category: "Bills" },
    ];

    const categories = extractCategories(transactions);
    expect(categories).toEqual(["Bills", "Food & Drink", "Travel"]);
  });

  it("returns empty array for empty transaction list", () => {
    expect(extractCategories([])).toEqual([]);
  });
});

describe("Dashboard Helpers - Filter State Transitions", () => {
  const customState: TransactionFilterState = {
    selectedAccountType: "credit",
    selectedAccountId: "acc_card_1",
    selectedAccountIds: ["acc_card_1"],
    categoryFilter: "Shopping",
    typeFilter: "expense",
    searchQuery: "Amazon",
    sortBy: "amount",
    sortOrder: "asc",
  };

  it("applyAccountTypeFilter resets accountId, accountIds, and categoryFilter", () => {
    const updated = applyAccountTypeFilter(customState, "depository");
    expect(updated.selectedAccountType).toBe("depository");
    expect(updated.selectedAccountId).toBe("all");
    expect(updated.selectedAccountIds).toEqual([]);
    expect(updated.categoryFilter).toBe("all");
    // Preserves unrelated filters
    expect(updated.searchQuery).toBe("Amazon");
    expect(updated.typeFilter).toBe("expense");
    expect(updated.sortBy).toBe("amount");
  });

  it("applyAccountFilter updates accountId, syncs selectedAccountIds, and resets categoryFilter", () => {
    const updated = applyAccountFilter(customState, "acc_card_2");
    expect(updated.selectedAccountId).toBe("acc_card_2");
    expect(updated.selectedAccountIds).toEqual(["acc_card_2"]);
    expect(updated.categoryFilter).toBe("all");
    expect(updated.selectedAccountType).toBe("credit");
  });

  it("applyAccountsFilter supports multi-select, deduplication, and single-account sync", () => {
    const multi = applyAccountsFilter(customState, ["acc_1", "acc_2", "acc_1", "all", ""]);
    expect(multi.selectedAccountIds).toEqual(["acc_1", "acc_2"]);
    expect(multi.selectedAccountId).toBe("all");
    expect(multi.categoryFilter).toBe("all");

    const single = applyAccountsFilter(customState, ["acc_2"]);
    expect(single.selectedAccountIds).toEqual(["acc_2"]);
    expect(single.selectedAccountId).toBe("acc_2");

    const cleared = applyAccountsFilter(customState, []);
    expect(cleared.selectedAccountIds).toEqual([]);
    expect(cleared.selectedAccountId).toBe("all");
  });

  it("buildTransactionsQueryParams serializes multiple accountIds", () => {
    const params = buildTransactionsQueryParams({
      accountId: "acc_1",
      accountIds: ["acc_1", "acc_2"],
    });
    expect(params.get("accountIds")).toBe("acc_1,acc_2");
    expect(params.get("accountId")).toBeNull();
  });

  it("resetTransactionFilters resets back to defaults", () => {
    const reset = resetTransactionFilters();
    expect(reset).toEqual(DEFAULT_TRANSACTION_FILTERS);
  });
});

describe("Dashboard Helpers - getAccountDisplayName", () => {
  it("prioritizes official_name when present", () => {
    const acc = {
      name: "Plaid Checking",
      official_name: "JPMorgan Chase Premier Platinum Checking",
    };
    expect(getAccountDisplayName(acc)).toBe("JPMorgan Chase Premier Platinum Checking");
  });

  it("supports camelCase officialName", () => {
    const acc = {
      name: "Credit Card",
      officialName: "American Express Platinum Card",
    };
    expect(getAccountDisplayName(acc)).toBe("American Express Platinum Card");
  });

  it("supports accountName fallback", () => {
    const acc = {
      accountName: "Fidelity Brokerage",
    };
    expect(getAccountDisplayName(acc)).toBe("Fidelity Brokerage");
  });

  it("falls back to name when official_name is empty or null", () => {
    const acc1 = { name: "Savings", official_name: null };
    expect(getAccountDisplayName(acc1)).toBe("Savings");

    const acc2 = { name: "Savings", official_name: "   " };
    expect(getAccountDisplayName(acc2)).toBe("Savings");
  });

  it("filters down to standard alphabet and removes extra ascii symbols like ® and ™", () => {
    expect(getAccountDisplayName({ official_name: "Platinum Card®" })).toBe("Platinum Card");
    expect(getAccountDisplayName({ official_name: "Ultimate Rewards®" })).toBe("Ultimate Rewards");
    expect(getAccountDisplayName({ official_name: "Chase Sapphire Preferred® Card" })).toBe("Chase Sapphire Preferred Card");
  });

  it("includes and standardizes SM in account display name", () => {
    expect(getAccountDisplayName({ official_name: "UnitedSM Explorer Card" })).toBe("United SM Explorer Card");
    expect(getAccountDisplayName({ official_name: "United QuestSM Card" })).toBe("United Quest SM Card");
    expect(getAccountDisplayName({ official_name: "United Club℠ Infinite Card" })).toBe("United Club SM Infinite Card");
  });

  it("returns empty string when account is null or undefined", () => {
    expect(getAccountDisplayName(null)).toBe("");
    expect(getAccountDisplayName(undefined)).toBe("");
  });
});

describe("Dashboard Helpers - calculateCreditUtilization", () => {
  it("returns 0% when current_balance is negative (overpayment / negative amount due)", () => {
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 1000,
        current_balance: -50,
      })
    ).toBe(0);
  });

  it("returns 0% when current_balance is 0", () => {
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 5000,
        current_balance: 0,
      })
    ).toBe(0);
  });

  it("returns 0% when current_balance is null or undefined", () => {
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 5000,
        current_balance: null,
      })
    ).toBe(0);
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 5000,
      })
    ).toBe(0);
  });

  it("returns rounded percentage between 0 and 100 for normal credit usage", () => {
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 1000,
        current_balance: 250,
      })
    ).toBe(25);
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 3000,
        current_balance: 1000,
      })
    ).toBe(33);
  });

  it("caps utilization at 100% when balance exceeds limit", () => {
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 1000,
        current_balance: 1500,
      })
    ).toBe(100);
  });

  it("returns null when account is not a credit account", () => {
    expect(
      calculateCreditUtilization({
        type: "depository",
        limit_amount: 1000,
        current_balance: -50,
      })
    ).toBeNull();
    expect(
      calculateCreditUtilization({
        type: "loan",
        limit_amount: 10000,
        current_balance: 5000,
      })
    ).toBeNull();
  });

  it("returns null when limit_amount is missing, 0, or negative", () => {
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: null,
        current_balance: 100,
      })
    ).toBeNull();
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: 0,
        current_balance: 100,
      })
    ).toBeNull();
    expect(
      calculateCreditUtilization({
        type: "credit",
        limit_amount: -500,
        current_balance: 100,
      })
    ).toBeNull();
  });
});

describe("Dashboard Helpers - computeAccountCategorySummaries", () => {
  it("computes counts, totals, and titles for each category and overall assets", () => {
    const accounts = [
      { type: "depository", current_balance: 1500 },
      { type: "depository", current_balance: 3500 },
      { type: "investment", current_balance: 25000 },
      { type: "credit", current_balance: 1200 },
      { type: "credit", current_balance: 300 },
      { type: "loan", current_balance: 18000 },
      { type: "depository", current_balance: null },
    ];

    const summaries = computeAccountCategorySummaries(accounts);

    expect(summaries.all).toMatchObject({
      id: "all",
      title: "All Accounts Combined",
      count: 7,
      total: 10500,
    });

    expect(summaries.depository).toMatchObject({
      id: "depository",
      title: "Total Cash & Checking Accounts",
      count: 3,
      total: 5000,
    });

    expect(summaries.investment).toMatchObject({
      id: "investment",
      title: "Total Investment Accounts",
      count: 1,
      total: 25000,
    });

    expect(summaries.credit).toMatchObject({
      id: "credit",
      title: "Total Credit Card Accounts",
      count: 2,
      total: 1500,
    });

    expect(summaries.loan).toMatchObject({
      id: "loan",
      title: "Total Loan & Mortgage Accounts",
      count: 1,
      total: 18000,
    });
  });

  it("returns zero counts and totals when accounts list is empty", () => {
    const summaries = computeAccountCategorySummaries([]);

    expect(summaries.all.count).toBe(0);
    expect(summaries.all.total).toBe(0);
    expect(summaries.depository.count).toBe(0);
    expect(summaries.depository.total).toBe(0);
    expect(summaries.investment.count).toBe(0);
    expect(summaries.investment.total).toBe(0);
    expect(summaries.credit.count).toBe(0);
    expect(summaries.credit.total).toBe(0);
    expect(summaries.loan.count).toBe(0);
    expect(summaries.loan.total).toBe(0);
  });
});

