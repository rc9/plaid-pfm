import test from "node:test";
import assert from "node:assert/strict";
import { TransactionsService } from "./TransactionsService";
import {
  DatabaseAdapter,
  Transaction,
  FinancialStats,
  CashflowBreakdownData,
} from "@/lib/db/types";
import { screenCache } from "@/lib/cache/screen-cache";

test.beforeEach(() => {
  screenCache.clear();
});

function createMockDb(overrides: Partial<DatabaseAdapter> = {}): DatabaseAdapter {
  return {
    init: async () => {},
    getPlaidLinks: async () => [],
    getPlaidLink: async () => null,
    savePlaidLink: async (l) => l as any,
    updatePlaidLinkCursor: async () => {},
    deletePlaidLink: async () => {},
    getAccounts: async () => [],
    getAccount: async () => null,
    saveAccounts: async () => {},
    updateAccountName: async (id, userId, name) => ({ id, name } as any),
    getTransactions: async () => ({ transactions: [], total: 0 }),
    getTransactionStats: async () => ({} as any),
    getCashflowBreakdown: async () => ({} as any),
    upsertTransactions: async () => {},
    deleteTransactions: async () => {},
    getUserById: async () => null,
    getUserByEmail: async () => null,
    upsertUser: async (u) => u as any,
    getPasskeysByUserId: async () => [],
    getPasskeyById: async () => null,
    savePasskey: async () => {},
    updatePasskeyCounter: async () => {},
    deletePasskey: async () => {},
    createSession: async (s) => s as any,
    getSessionByToken: async () => null,
    deleteSession: async () => {},
    deleteUserSessions: async () => {},
    getAccountBenefitStates: async () => [],
    getAccountBenefitStatesByUser: async () => [],
    getAccountBenefitState: async () => null,
    upsertAccountBenefitState: async (s) => s as any,
    deleteAccountBenefitStates: async () => {},
    getTransactionsForAccount: async () => [],
    getLatestTransactionForAccount: async () => null,
    getEarliestTransactionForAccount: async () => null,
    getBills: async () => [],
    getBill: async () => null,
    upsertBill: async (b) => b as any,
    markBillPaid: async (id) => ({ id } as any),
    updateBillDueDate: async (id, userId, dueDateOverride) => ({ id, dueDateOverride } as any),
    deleteBill: async () => {},
    getBillNotificationSettings: async () => null,
    upsertBillNotificationSettings: async (s) => s as any,
    ...overrides,
  };
}

test("TransactionsService", async (t) => {
  await t.test("getTransactions delegates to db.getTransactions with filter params", async () => {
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
    const mockDb = createMockDb({
      getTransactions: async (filters) => {
        receivedFilters = filters;
        return { transactions: [mockTx], total: 1 };
      },
    });

    const service = new TransactionsService(mockDb);
    const filters = {
      userId: "user_test",
      accountId: "acc_1",
      search: "trader",
      limit: 20,
      offset: 0,
    };

    const result = await service.getTransactions(filters);

    assert.deepEqual(receivedFilters, filters);
    assert.equal(result.total, 1);
    assert.deepEqual(result.transactions, [mockTx]);
  });

  await t.test("getStats delegates to db.getTransactionStats with filter params", async () => {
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
    const mockDb = createMockDb({
      getTransactionStats: async (filters) => {
        receivedFilters = filters;
        return mockStats;
      },
    });

    const service = new TransactionsService(mockDb);
    const filters = {
      userId: "user_test",
      accountId: "acc_1",
      accountType: "credit",
    };

    const result = await service.getStats(filters);

    assert.deepEqual(receivedFilters, filters);
    assert.deepEqual(result, mockStats);
  });

  await t.test("getCashflowBreakdown delegates to db.getCashflowBreakdown with filter params", async () => {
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
    const mockDb = createMockDb({
      getCashflowBreakdown: async (filters) => {
        receivedFilters = filters;
        return mockBreakdown;
      },
    });

    const service = new TransactionsService(mockDb);
    const filters = {
      userId: "user_test",
      timeframe: "monthly" as const,
      year: "2026",
    };

    const result = await service.getCashflowBreakdown(filters);

    assert.deepEqual(receivedFilters, filters);
    assert.deepEqual(result, mockBreakdown);
  });

  await t.test("getStats caches overall queries but bypasses for accountId filter", async () => {
    let dbCallCount = 0;
    const mockDb = createMockDb({
      getTransactionStats: async (_filters) => {
        dbCallCount++;
        return {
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
        };
      },
    });

    const service = new TransactionsService(mockDb);

    // Call 1: Overall query -> DB called
    await service.getStats({ userId: "user_stats_1" });
    assert.equal(dbCallCount, 1);

    // Call 2: Overall query -> Cache hit, DB not called
    await service.getStats({ userId: "user_stats_1" });
    assert.equal(dbCallCount, 1);

    // Call 3: Filtered query -> Bypasses cache, calls DB
    await service.getStats({ userId: "user_stats_1", accountId: "acc_specific" });
    assert.equal(dbCallCount, 2);
  });
});
