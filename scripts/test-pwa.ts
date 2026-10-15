import test from "node:test";
import assert from "node:assert/strict";
import {
  isStandalone,
  isPhoneDevice,
  isDownloadedOnPhone,
  setDownloadedOnPhoneOverride,
} from "../lib/pwa";
import { pwaStorage } from "../lib/pwa-storage";
import { STORES, openDb, closeDb } from "../lib/indexed-db";
import { Account, FinancialStats, Transaction, CashflowBreakdownData } from "../lib/db/types";
import type { BillsCalendarData } from "../services/bills.service";
import type { BenefitsDashboardData } from "../lib/benefits/types";
import type { AccountsResponse } from "../app-services/accounts/AccountsService";

// Setup browser globals for test environment
class MockIDBRequest {
  result: any = null;
  error: any = null;
  onsuccess: any = null;
  onerror: any = null;
  onupgradeneeded: any = null;
}

class MockIDBTransaction {
  db: any;
  mode: string;
  oncomplete: any = null;
  onerror: any = null;
  onabort: any = null;

  constructor(db: any, mode: string) {
    this.db = db;
    this.mode = mode;
  }

  objectStore(name: string) {
    return this.db.stores.get(name);
  }
}

class MockIDBIndex {
  store: MockIDBObjectStore;
  name: string;
  keyPath: string;

  constructor(store: MockIDBObjectStore, name: string, keyPath: string) {
    this.store = store;
    this.name = name;
    this.keyPath = keyPath;
  }

  getAll(query?: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      const items = Array.from(this.store.data.values()).filter((item: any) => {
        return query === undefined || item[this.keyPath] === query;
      });
      req.result = items;
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }
}

class MockIDBObjectStore {
  name: string;
  keyPath: string;
  data = new Map<any, any>();
  indexes = new Map<string, MockIDBIndex>();

  constructor(name: string, keyPath: string) {
    this.name = name;
    this.keyPath = keyPath;
  }

  createIndex(name: string, keyPath: string) {
    const index = new MockIDBIndex(this, name, keyPath);
    this.indexes.set(name, index);
    return index;
  }

  index(name: string) {
    const idx = this.indexes.get(name);
    if (!idx) throw new Error(`Index not found: ${name}`);
    return idx;
  }

  get(key: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      req.result = this.data.get(key);
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  getAll() {
    const req = new MockIDBRequest();
    setTimeout(() => {
      req.result = Array.from(this.data.values());
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  put(value: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      const key = value[this.keyPath];
      this.data.set(key, value);
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  delete(key: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      this.data.delete(key);
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  clear() {
    const req = new MockIDBRequest();
    setTimeout(() => {
      this.data.clear();
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }
}

class MockIDBDatabase {
  name: string;
  version: number;
  stores = new Map<string, MockIDBObjectStore>();
  objectStoreNames = {
    contains: (name: string) => this.stores.has(name),
  };
  onclose: any = null;

  constructor(name: string, version: number) {
    this.name = name;
    this.version = version;
  }

  createObjectStore(name: string, options: { keyPath: string }) {
    const store = new MockIDBObjectStore(name, options.keyPath);
    this.stores.set(name, store);
    return store;
  }

  transaction(storeNames: string | string[], mode: string) {
    const tx = new MockIDBTransaction(this, mode);
    setTimeout(() => {
      if (tx.oncomplete) tx.oncomplete();
    }, 5);
    return tx;
  }

  close() {
    if (this.onclose) this.onclose();
  }
}

const mockIndexedDB = {
  db: new MockIDBDatabase("ego-pfm-db", 1),
  open(name: string, version: number) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      req.result = this.db;
      if (req.onupgradeneeded) {
        req.onupgradeneeded({ target: req });
      }
      if (req.onsuccess) {
        req.onsuccess();
      }
    }, 0);
    return req;
  },
};

(global as any).window = {
  indexedDB: mockIndexedDB,
  innerWidth: 390,
  matchMedia: (query: string) => ({
    matches: query === "(display-mode: standalone)" || query === "(pointer: coarse)",
  }),
  navigator: {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    standalone: true,
  },
};
Object.defineProperty(global, "navigator", {
  value: (global as any).window.navigator,
  configurable: true,
  writable: true,
});

test("pwa-utils detection", async (t) => {
  await t.test("detects standalone display mode", () => {
    assert.equal(isStandalone(), true);
  });

  await t.test("detects phone device", () => {
    assert.equal(isPhoneDevice(), true);
  });

  await t.test("detects downloaded on phone when both standalone and phone", () => {
    assert.equal(isDownloadedOnPhone(), true);
  });

  await t.test("respects downloaded on phone override", () => {
    setDownloadedOnPhoneOverride(false);
    assert.equal(isDownloadedOnPhone(), false);

    setDownloadedOnPhoneOverride(true);
    assert.equal(isDownloadedOnPhone(), true);

    setDownloadedOnPhoneOverride(null);
  });
});

test("pwaStorage - when NOT downloaded on phone", async (t) => {
  setDownloadedOnPhoneOverride(false);
  closeDb();

  const mockAccount: Account = {
    id: "acc_1",
    user_id: "usr_mock",
    item_id: "item_1",
    name: "Sapphire Reserve",
    official_name: "Chase Sapphire Reserve",
    mask: "1234",
    type: "credit",
    subtype: "credit card",
    current_balance: 1500,
    available_balance: 8500,
    limit_amount: 10000,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  await t.test("does NOT save accounts to indexeddb", async () => {
    await pwaStorage.saveAccounts([mockAccount]);
    const accounts = await pwaStorage.getAccounts();
    assert.deepEqual(accounts, []);
  });

  await t.test("does NOT save stats to indexeddb", async () => {
    const stats: FinancialStats = {
      netWorth: 50000,
      totalAssets: 60000,
      totalLiabilities: 10000,
      cashAssets: 20000,
      investmentAssets: 40000,
      creditDebt: 2000,
      mortgageDebt: 0,
      otherDebt: 8000,
      totalSpend: 3200,
      totalIncome: 7500,
      netCashflow: 4300,
      categories: [],
      accounts: [],
    };
    await pwaStorage.saveStats("all", stats);
    const retrieved = await pwaStorage.getStats("all");
    assert.equal(retrieved, null);
  });

  await t.test("does NOT save or return transactions", async () => {
    const tx: Transaction = {
      id: "tx_1",
      account_id: "acc_1",
      amount: 45.5,
      date: "2026-09-20",
      authorized_date: null,
      name: "Starbucks",
      merchant_name: "Starbucks",
      category: "Food & Drink",
      category_detailed: "Coffee Shop",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await pwaStorage.saveTransactions([tx]);
    const res = await pwaStorage.getTransactions();
    assert.equal(res.total, 0);
    assert.deepEqual(res.transactions, []);
  });

  await t.test("does NOT save or return plaid config to indexeddb", async () => {
    await pwaStorage.savePlaidConfig({
      clientId: "phone_client_id",
      secret: "phone_secret",
      environment: "sandbox",
    });
    const config = await pwaStorage.getPlaidConfig();
    assert.equal(config, null);
  });

  await t.test("does NOT save or return API responses when not downloaded on phone", async () => {
    await pwaStorage.saveApiResponse("test_key", { foo: "bar" });
    const apiRes = await pwaStorage.getApiResponse("test_key");
    assert.equal(apiRes, null);

    const mockBillsData: BillsCalendarData = {
      month: "2026-10",
      bills: [],
      summary: {
        totalStatementDue: 0,
        totalMinimumDue: 0,
        totalPaidThisMonth: 0,
        upcomingCount: 0,
        dueSoonCount: 0,
        overdueCount: 0,
        paidCount: 0,
        nextBillDue: null,
      },
      notificationSettings: {
        id: "notif_1",
        userId: "usr_mock",
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      },
    };
    await pwaStorage.saveBills("2026-10", mockBillsData);
    const bills = await pwaStorage.getBills("2026-10");
    assert.equal(bills, null);

    const mockBenefitsData: BenefitsDashboardData = {
      totalRealizedRounded: 0,
      totalTargetRounded: 0,
      realizedPercentage: 0,
      activePerksCount: 0,
      completedPerksCount: 0,
      expiringThisMonthCount: 0,
      cards: [],
    };
    await pwaStorage.saveBenefits(mockBenefitsData);
    const benefits = await pwaStorage.getBenefits();
    assert.equal(benefits, null);
  });
});

test("pwaStorage - when downloaded on phone", async (t) => {
  setDownloadedOnPhoneOverride(true);
  closeDb();

  const mockAccount1: Account = {
    id: "acc_1",
    user_id: "usr_mock",
    item_id: "item_1",
    name: "Chase Sapphire",
    official_name: null,
    mask: "1111",
    type: "credit",
    subtype: "credit card",
    current_balance: 1200,
    available_balance: 8800,
    limit_amount: 10000,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  const mockAccount2: Account = {
    id: "acc_2",
    user_id: "usr_mock",
    item_id: "item_2",
    name: "Checking",
    official_name: null,
    mask: "2222",
    type: "depository",
    subtype: "checking",
    current_balance: 5400,
    available_balance: 5400,
    limit_amount: null,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  await t.test("saves and retrieves accounts", async () => {
    await pwaStorage.saveAccounts([mockAccount1, mockAccount2]);
    const accounts = await pwaStorage.getAccounts();
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0].name, "Chase Sapphire");
  });

  await t.test("saves and retrieves financial stats", async () => {
    const stats: FinancialStats = {
      netWorth: 4200,
      totalAssets: 5400,
      totalLiabilities: 1200,
      cashAssets: 5400,
      investmentAssets: 0,
      creditDebt: 1200,
      mortgageDebt: 0,
      otherDebt: 0,
      totalSpend: 1200,
      totalIncome: 3500,
      netCashflow: 2300,
      categories: [{ category: "Dining", amount: 200, percentage: 10, count: 4 }],
      accounts: [],
    };
    await pwaStorage.saveStats("stats_all_all", stats);
    const retrieved = await pwaStorage.getStats("stats_all_all");
    assert.ok(retrieved);
    assert.equal(retrieved?.netWorth, 4200);
  });

  await t.test("saves, filters, and sorts transactions", async () => {
    const txs: Transaction[] = [
      {
        id: "tx_1",
        account_id: "acc_1",
        amount: 50.0,
        date: "2026-09-21",
        authorized_date: null,
        name: "Trader Joe's",
        merchant_name: "Trader Joe's",
        category: "Groceries",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-21T00:00:00Z",
        updated_at: "2026-09-21T00:00:00Z",
      },
      {
        id: "tx_2",
        account_id: "acc_1",
        amount: 15.0,
        date: "2026-09-22",
        authorized_date: null,
        name: "Blue Bottle Coffee",
        merchant_name: "Blue Bottle",
        category: "Dining",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-22T00:00:00Z",
        updated_at: "2026-09-22T00:00:00Z",
      },
      {
        id: "tx_3",
        account_id: "acc_2",
        amount: -2500.0,
        date: "2026-09-20",
        authorized_date: null,
        name: "Payroll Direct Deposit",
        merchant_name: "Acme Corp",
        category: "Income",
        category_detailed: null,
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-20T00:00:00Z",
        updated_at: "2026-09-20T00:00:00Z",
      },
    ];

    await pwaStorage.saveTransactions(txs);

    // All transactions
    const all = await pwaStorage.getTransactions();
    assert.equal(all.total, 3);
    assert.equal(all.transactions[0].id, "tx_2"); // latest date first by default

    // Filter by account
    const acc1Txs = await pwaStorage.getTransactions({ accountId: "acc_1" });
    assert.equal(acc1Txs.total, 2);

    // Filter by search
    const searchTxs = await pwaStorage.getTransactions({ search: "coffee" });
    assert.equal(searchTxs.total, 1);
    assert.equal(searchTxs.transactions[0].name, "Blue Bottle Coffee");

    // Filter by expense
    const expenseTxs = await pwaStorage.getTransactions({ type: "expense" });
    assert.equal(expenseTxs.total, 2);

    // Filter by income
    const incomeTxs = await pwaStorage.getTransactions({ type: "income" });
    assert.equal(incomeTxs.total, 1);
    assert.equal(incomeTxs.transactions[0].name, "Payroll Direct Deposit");
  });

  await t.test("saves, updates, and retrieves plaid config", async () => {
    await pwaStorage.savePlaidConfig({
      clientId: "test_pwa_client_id",
      secret: "test_pwa_secret",
      environment: "sandbox",
    });
    const config = await pwaStorage.getPlaidConfig();
    assert.ok(config);
    assert.equal(config?.clientId, "test_pwa_client_id");
    assert.equal(config?.secret, "test_pwa_secret");
    assert.equal(config?.environment, "sandbox");
    assert.ok(config?.updatedAt);

    // Update config
    await pwaStorage.savePlaidConfig({
      clientId: "updated_client_id",
      secret: "updated_secret",
      environment: "development",
    });
    const updated = await pwaStorage.getPlaidConfig();
    assert.ok(updated);
    assert.equal(updated?.clientId, "updated_client_id");
    assert.equal(updated?.secret, "updated_secret");
    assert.equal(updated?.environment, "development");
  });

  await t.test("saves and retrieves server plaid configuration status", async () => {
    await pwaStorage.saveServerPlaidStatus(true);
    const status = await pwaStorage.getServerPlaidStatus();
    assert.equal(status, true);

    await pwaStorage.saveServerPlaidStatus(false);
    const statusFalse = await pwaStorage.getServerPlaidStatus();
    assert.equal(statusFalse, false);
  });

  await t.test("saves, retrieves, and invalidates generic API responses", async () => {
    await pwaStorage.saveApiResponse("custom_endpoint", { message: "ok", count: 42 });
    const cached = await pwaStorage.getApiResponse<{ message: string; count: number }>("custom_endpoint");
    assert.ok(cached);
    assert.equal(cached?.count, 42);

    await pwaStorage.invalidateApiResponse("custom_endpoint");
    const invalidated = await pwaStorage.getApiResponse("custom_endpoint");
    assert.equal(invalidated, null);
  });

  await t.test("saves and retrieves bills calendar data per month", async () => {
    const octBills: BillsCalendarData = {
      month: "2026-10",
      bills: [
        {
          id: "bill_oct_1",
          userId: "usr_mock",
          accountId: "acc_1",
          name: "Electric Utility",
          statementAmount: 145.5,
          minimumAmountDue: null,
          dueDate: "2026-10-15",
          isPaid: false,
          isGuessedPaid: false,
          status: "upcoming",
          daysRemaining: 10,
          paidDate: null,
          paidTransactionIds: [],
          paidTransactions: [],
          isPaidOverridden: false,
          autoPayEnabled: false,
          category: null,
          notes: null,
          createdAt: "2026-10-01T00:00:00Z",
          updatedAt: "2026-10-01T00:00:00Z",
        },
      ],
      summary: {
        totalStatementDue: 145.5,
        totalMinimumDue: 0,
        totalPaidThisMonth: 0,
        upcomingCount: 1,
        dueSoonCount: 0,
        overdueCount: 0,
        paidCount: 0,
        nextBillDue: null,
      },
      notificationSettings: {
        id: "notif_oct",
        userId: "usr_mock",
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      },
    };

    const novBills: BillsCalendarData = {
      month: "2026-11",
      bills: [
        {
          id: "bill_nov_1",
          userId: "usr_mock",
          accountId: "acc_1",
          name: "Electric Utility",
          statementAmount: 150.0,
          minimumAmountDue: null,
          dueDate: "2026-11-15",
          isPaid: false,
          isGuessedPaid: false,
          status: "upcoming",
          daysRemaining: 40,
          paidDate: null,
          paidTransactionIds: [],
          paidTransactions: [],
          isPaidOverridden: false,
          autoPayEnabled: false,
          category: null,
          notes: null,
          createdAt: "2026-11-01T00:00:00Z",
          updatedAt: "2026-11-01T00:00:00Z",
        },
      ],
      summary: {
        totalStatementDue: 150.0,
        totalMinimumDue: 0,
        totalPaidThisMonth: 0,
        upcomingCount: 1,
        dueSoonCount: 0,
        overdueCount: 0,
        paidCount: 0,
        nextBillDue: null,
      },
      notificationSettings: {
        id: "notif_nov",
        userId: "usr_mock",
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: "2026-11-01T00:00:00Z",
        updatedAt: "2026-11-01T00:00:00Z",
      },
    };

    await pwaStorage.saveBills("2026-10", octBills);
    await pwaStorage.saveBills("2026-11", novBills);

    const cachedOct = await pwaStorage.getBills("2026-10");
    const cachedNov = await pwaStorage.getBills("2026-11");

    assert.ok(cachedOct);
    assert.equal(cachedOct?.month, "2026-10");
    assert.equal(cachedOct?.bills.length, 1);
    assert.equal(cachedOct?.bills[0].name, "Electric Utility");

    assert.ok(cachedNov);
    assert.equal(cachedNov?.month, "2026-11");
    assert.equal(cachedNov?.bills[0].statementAmount, 150.0);
  });

  await t.test("writes break the cache for that specific item / month (bills)", async () => {
    // When marking bill_oct_1 paid, invalidateBill breaks the cache for that specific month
    await pwaStorage.invalidateBill("bill_oct_1", "2026-10");

    const cachedOctAfterWrite = await pwaStorage.getBills("2026-10");
    assert.equal(cachedOctAfterWrite, null); // Oct cache was broken!

    // Nov bills remain cached because write was specific to Oct item
    const cachedNovIntact = await pwaStorage.getBills("2026-11");
    assert.ok(cachedNovIntact);
    assert.equal(cachedNovIntact?.month, "2026-11");

    // Invalidate all bills without month clears remaining
    await pwaStorage.invalidateBills();
    const cachedNovCleared = await pwaStorage.getBills("2026-11");
    assert.equal(cachedNovCleared, null);
  });

  await t.test("saves, retrieves, and invalidates credit card benefits on write/recalculation", async () => {
    const mockBenefitsData: BenefitsDashboardData = {
      totalRealizedRounded: 100,
      totalTargetRounded: 300,
      realizedPercentage: 33,
      activePerksCount: 1,
      completedPerksCount: 0,
      expiringThisMonthCount: 0,
      cards: [
        {
          account: {
            id: mockAccount1.id,
            name: mockAccount1.name,
            officialName: mockAccount1.official_name,
            mask: mockAccount1.mask,
            colorGradient: mockAccount1.color_gradient,
          },
          cardConfig: {
            id: "csr",
            name: "Sapphire Reserve",
            matchNames: ["sapphire"],
            benefits: [],
          },
          benefits: [],
          previousBenefits: [],
          totalRealizedRounded: 100,
          totalLimitRounded: 300,
        },
      ],
    };

    await pwaStorage.saveBenefits(mockBenefitsData);
    const cached = await pwaStorage.getBenefits();
    assert.ok(cached);
    assert.equal(cached?.totalRealizedRounded, 100);

    // Recalculation write breaks the benefits cache
    await pwaStorage.invalidateBenefits();
    const invalidated = await pwaStorage.getBenefits();
    assert.equal(invalidated, null);
  });

  await t.test("saves and retrieves cashflow breakdown per timeframe and period (full response)", async () => {
    const mockBreakdownData: CashflowBreakdownData = {
      timeframe: "monthly",
      selectedPeriod: "2026-10",
      periodLabel: "October 2026",
      availableMonths: ["2026-10"],
      availableYears: ["2026"],
      inflow: 5000,
      outflow: 3200,
      net: 1800,
      savingsRate: 36,
      isCategoryFiltered: false,
      comparisonMonths: [],
      topOutflows: [],
      topInflows: [],
      allCategories: ["housing", "food"],
      accounts: [
        {
          id: "acc_1",
          name: "Chase Sapphire",
          official_name: null,
          mask: "1111",
          type: "credit",
          currentBalance: 1200,
        },
      ],
    };

    // Save full monthly response
    await pwaStorage.saveBreakdown("monthly", "2026-10", mockBreakdownData);

    const retrieved = await pwaStorage.getBreakdown("monthly", "2026-10");
    assert.ok(retrieved);
    assert.equal(retrieved?.selectedPeriod, "2026-10");
    assert.equal(retrieved?.inflow, 5000);
    assert.equal(retrieved?.net, 1800);

    // Invalidate breakdown cache
    await pwaStorage.invalidateBreakdown("monthly", "2026-10");
    const afterInvalidation = await pwaStorage.getBreakdown("monthly", "2026-10");
    assert.equal(afterInvalidation, null);
  });

  await t.test("saves accounts response and breaks cache for specific item on account rename", async () => {
    const accountsResp: AccountsResponse = {
      accounts: [mockAccount1, mockAccount2],
      links: [],
    };

    await pwaStorage.saveAccountsResponse(accountsResp);
    const cached = await pwaStorage.getAccountsResponse();
    assert.ok(cached);
    assert.equal(cached?.accounts.length, 2);

    const storedAccounts = await pwaStorage.getAccounts();
    assert.equal(storedAccounts.length, 2);

    // Write operation: Renaming acc_1 breaks the cache for that specific item
    await pwaStorage.invalidateAccount("acc_1");

    // acc_1 is removed from ACCOUNTS store
    const accountsAfter = await pwaStorage.getAccounts();
    assert.equal(accountsAfter.find((a) => a.id === "acc_1"), undefined);
    assert.equal(accountsAfter.find((a) => a.id === "acc_2")?.id, "acc_2");

    // Full accounts API response cache was broken
    const respAfter = await pwaStorage.getAccountsResponse();
    assert.equal(respAfter, null);
  });

  await t.test("data sync invalidates all API response cache while preserving user auth and BYOK", async () => {
    // 1. Setup cached state: auth, BYOK, accounts, stats, bills, benefits
    await pwaStorage.saveAuthUser({ id: "usr_mock", email: "user@example.com", name: "User", image: null });
    await pwaStorage.savePlaidConfig({ clientId: "byok_id", secret: "byok_sec", environment: "sandbox" });
    await pwaStorage.saveServerPlaidStatus(true);

    await pwaStorage.saveAccounts([mockAccount1]);
    await pwaStorage.saveStats("stats_all_all", {
      netWorth: 1000,
      totalAssets: 1000,
      totalLiabilities: 0,
      cashAssets: 1000,
      investmentAssets: 0,
      creditDebt: 0,
      mortgageDebt: 0,
      otherDebt: 0,
      totalSpend: 0,
      totalIncome: 1000,
      netCashflow: 1000,
      categories: [],
      accounts: [],
    });
    await pwaStorage.saveBills("2026-10", {
      month: "2026-10",
      bills: [],
      summary: {
        totalStatementDue: 0,
        totalMinimumDue: 0,
        totalPaidThisMonth: 0,
        upcomingCount: 0,
        dueSoonCount: 0,
        overdueCount: 0,
        paidCount: 0,
        nextBillDue: null,
      },
      notificationSettings: {
        id: "notif_sync",
        userId: "usr_mock",
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: "2026-10-01T00:00:00Z",
        updatedAt: "2026-10-01T00:00:00Z",
      },
    });
    await pwaStorage.saveBenefits({
      totalRealizedRounded: 0,
      totalTargetRounded: 0,
      realizedPercentage: 0,
      activePerksCount: 0,
      completedPerksCount: 0,
      expiringThisMonthCount: 0,
      cards: [],
    });

    // Verify all are present before sync
    assert.ok(await pwaStorage.getAuthUser());
    assert.ok(await pwaStorage.getPlaidConfig());
    assert.equal(await pwaStorage.getServerPlaidStatus(), true);
    assert.ok((await pwaStorage.getAccounts()).length > 0);
    assert.ok(await pwaStorage.getStats("stats_all_all"));
    assert.ok(await pwaStorage.getBills("2026-10"));
    assert.ok(await pwaStorage.getBenefits());

    // 2. Data sync occurs: invalidates all API response cache!
    await pwaStorage.invalidateAllApiCache();

    // 3. Verify all API cache is wiped
    assert.deepEqual(await pwaStorage.getAccounts(), []);
    assert.equal(await pwaStorage.getStats("stats_all_all"), null);
    assert.equal(await pwaStorage.getBills("2026-10"), null);
    assert.equal(await pwaStorage.getBenefits(), null);
    assert.equal((await pwaStorage.getTransactions()).total, 0);

    // 4. Verify auth user and BYOK config remain intact
    const authUser = await pwaStorage.getAuthUser();
    assert.ok(authUser);
    assert.equal(authUser?.id, "usr_mock");

    const plaidConfig = await pwaStorage.getPlaidConfig();
    assert.ok(plaidConfig);
    assert.equal(plaidConfig?.clientId, "byok_id");

    const serverPlaidStatus = await pwaStorage.getServerPlaidStatus();
    assert.equal(serverPlaidStatus, true);
  });

  await t.test("clears all local data", async () => {
    await pwaStorage.clearAllLocalData();
    const accounts = await pwaStorage.getAccounts();
    assert.equal(accounts.length, 0);

    const txs = await pwaStorage.getTransactions();
    assert.equal(txs.total, 0);
  });
});
