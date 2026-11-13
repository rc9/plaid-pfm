import { describe, it, expect, vi, beforeEach } from "vitest";
import { TransactionsService } from "./TransactionsService";
import type { TransactionRepositoryPort } from "../ports/TransactionRepositoryPort";
import {
  Transaction,
  FinancialStats,
  CashflowBreakdownData,
} from "@/lib/db/types";
import { screenCache } from "@/lib/cache/screen-cache";

beforeEach(() => {
  screenCache.clear();
});

function createMockTransactionRepository(
  overrides: Partial<TransactionRepositoryPort> = {}
): TransactionRepositoryPort {
  return {
    getTransactions: vi.fn().mockResolvedValue({ transactions: [], total: 0 }),
    getTransactionStats: vi.fn().mockResolvedValue({} as any),
    getCashflowBreakdown: vi.fn().mockResolvedValue({} as any),
    upsertTransactions: vi.fn().mockResolvedValue(undefined),
    deleteTransactions: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("TransactionsService", () => {
  it("getTransactions delegates to repository.getTransactions with filter params", async () => {
    const mockTx: Transaction = {
      id: "tx_1",
      account_id: "acc_1",
      amount: 45.5,
      date: "2026-03-15",
      authorized_date: null,
      name: "Grocery Store",
      merchant_name: "Trader Joe's",
      category: "Food and Drink",
      category_detailed: "Groceries",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-03-15T00:00:00.000Z",
      updated_at: "2026-03-15T00:00:00.000Z",
    };

    let receivedFilters: any = null;
    const mockRepo = createMockTransactionRepository({
      getTransactions: vi.fn().mockImplementation(async (filters) => {
        receivedFilters = filters;
        return { transactions: [mockTx], total: 1 };
      }),
    });

    const service = new TransactionsService(mockRepo);
    const filters = {
      userId: "user_test",
      accountId: "acc_1",
      search: "trader",
      limit: 20,
      offset: 0,
    };

    const result = await service.getTransactions(filters);

    expect(receivedFilters).toEqual(filters);
    expect(result.total).toBe(1);
    expect(result.transactions).toEqual([mockTx]);
  });

  it("getStats delegates to repository.getTransactionStats with filter params", async () => {
    const mockStats: FinancialStats = {
      netWorth: 50000,
      totalAssets: 60000,
      totalLiabilities: 10000,
      cashAssets: 20000,
      investmentAssets: 40000,
      creditDebt: 5000,
      mortgageDebt: 0,
      otherDebt: 5000,
      totalSpend: 2500,
      totalIncome: 5000,
      netCashflow: 2500,
      categories: [],
      accounts: [],
    };

    let receivedFilters: any = null;
    const mockRepo = createMockTransactionRepository({
      getTransactionStats: vi.fn().mockImplementation(async (filters) => {
        receivedFilters = filters;
        return mockStats;
      }),
    });

    const service = new TransactionsService(mockRepo);
    const filters = {
      userId: "user_test",
      accountId: "acc_1",
      accountType: "credit",
    };

    const result = await service.getStats(filters);

    expect(receivedFilters).toEqual(filters);
    expect(result).toEqual(mockStats);
  });

  it("getCashflowBreakdown delegates to repository.getCashflowBreakdown with filter params", async () => {
    const mockBreakdown: CashflowBreakdownData = {
      timeframe: "monthly",
      selectedPeriod: "2026-03",
      periodLabel: "March 2026",
      availableMonths: ["2026-03"],
      availableYears: ["2026"],
      inflow: 5000,
      outflow: 2500,
      net: 2500,
      savingsRate: 50,
      isCategoryFiltered: false,
      comparisonMonths: [],
      topOutflows: [],
      topInflows: [],
      accounts: [],
      allCategories: [],
    };

    let receivedFilters: any = null;
    const mockRepo = createMockTransactionRepository({
      getCashflowBreakdown: vi.fn().mockImplementation(async (filters) => {
        receivedFilters = filters;
        return mockBreakdown;
      }),
    });

    const service = new TransactionsService(mockRepo);
    const filters = {
      userId: "user_test",
      timeframe: "monthly" as const,
      year: "2026",
    };

    const result = await service.getCashflowBreakdown(filters);

    expect(receivedFilters).toEqual(filters);
    expect(result).toEqual(mockBreakdown);
  });

  it("getStats caches overall queries but bypasses for accountId filter", async () => {
    const getStatsMock = vi.fn().mockResolvedValue({
      netWorth: 1000,
      totalAssets: 1000,
      totalLiabilities: 0,
      cashAssets: 1000,
      investmentAssets: 0,
      creditDebt: 0,
      mortgageDebt: 0,
      otherDebt: 0,
      totalSpend: 50,
      totalIncome: 500,
      netCashflow: 450,
      categories: [],
      accounts: [],
    });

    const mockRepo = createMockTransactionRepository({
      getTransactionStats: getStatsMock,
    });

    const service = new TransactionsService(mockRepo);

    // Call 1: Overall query -> DB called
    await service.getStats({ userId: "user_stats_1" });
    expect(getStatsMock).toHaveBeenCalledTimes(1);

    // Call 2: Overall query -> Cache hit, DB not called
    await service.getStats({ userId: "user_stats_1" });
    expect(getStatsMock).toHaveBeenCalledTimes(1);

    // Call 3: Filtered query -> Bypasses cache, calls DB
    await service.getStats({ userId: "user_stats_1", accountId: "acc_specific" });
    expect(getStatsMock).toHaveBeenCalledTimes(2);
  });
});
