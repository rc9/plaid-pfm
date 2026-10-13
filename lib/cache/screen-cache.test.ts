import test from "node:test";
import assert from "node:assert/strict";
import { ScreenCache, screenCache } from "./screen-cache";
import { BillsCalendarData, billsService } from "@/domains/bills/services/BillsService";
import { AccountsService, accountsService } from "@/domains/accounts/services/AccountsService";
import { TransactionsService } from "@/domains/transactions/services/TransactionsService";
import { DatabaseAdapter } from "@/lib/db/types";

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
    updateAccountName: async (id, userId, name) => ({ id, name, user_id: userId } as any),
    getTransactions: async () => ({ transactions: [], total: 0 }),
    getTransactionStats: async () => ({
      netWorth: 5000,
      totalAssets: 5000,
      totalLiabilities: 0,
      cashAssets: 5000,
      investmentAssets: 0,
      creditDebt: 0,
      mortgageDebt: 0,
      otherDebt: 0,
      totalSpend: 100,
      totalIncome: 1000,
      netCashflow: 900,
      categories: [],
      accounts: [{ id: "acc_1", name: "Original Checking", mask: "1111", currentBalance: 5000, limitAmount: null, totalSpend: 100, colorGradient: "" }],
    } as any),
    getCashflowBreakdown: async () => ({
      timeframe: "monthly",
      selectedPeriod: "2026-10",
      periods: [],
      inflowCategories: [],
      outflowCategories: [],
      accounts: [{ id: "acc_1", name: "Original Checking", user_id: "u1", item_id: null, mask: "1111", type: "depository", subtype: "checking", current_balance: 5000, available_balance: null, limit_amount: null, iso_currency_code: "USD", color_gradient: null, created_at: "", updated_at: "" }],
      inflowTotal: 1000,
      outflowTotal: 100,
      netSavings: 900,
      savingsRate: 90,
      unbudgetedSpend: 0,
    } as any),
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
    deleteBill: async () => {},
    getBillNotificationSettings: async () => null,
    upsertBillNotificationSettings: async (s) => s as any,
    ...overrides,
  };
}

test("ScreenCache - Core Lifecycle and Invalidation", async (t) => {
  await t.test("stores and retrieves screen data for a user", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "overview", { total: 100 });

    assert.equal(cache.has("user_1", "overview"), true);
    assert.deepEqual(cache.get("user_1", "overview"), { total: 100 });
    assert.equal(cache.get("user_2", "overview"), null);
  });

  await t.test("respects TTL expiration", async () => {
    const cache = new ScreenCache(50); // 50ms TTL
    cache.set("user_1", "stats", { val: 42 });

    assert.equal(cache.has("user_1", "stats"), true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(cache.has("user_1", "stats"), false);
    assert.equal(cache.get("user_1", "stats"), null);
  });

  await t.test("invalidates individual screens and whole users", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "stats", { s: 1 });
    cache.set("user_1", "accounts", { a: 1 });
    cache.set("user_2", "stats", { s: 2 });

    cache.invalidateScreen("user_1", "stats");
    assert.equal(cache.get("user_1", "stats"), null);
    assert.deepEqual(cache.get("user_1", "accounts"), { a: 1 });

    cache.invalidateUser("user_1");
    assert.equal(cache.get("user_1", "accounts"), null);
    assert.deepEqual(cache.get("user_2", "stats"), { s: 2 });

    cache.clear();
    assert.equal(cache.get("user_2", "stats"), null);
  });

  await t.test("invalidates screen prefixes", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "bills:2026-10", { month: "2026-10" });
    cache.set("user_1", "bills:2026-11", { month: "2026-11" });
    cache.set("user_1", "accounts", { accs: [] });

    cache.invalidateScreenPrefix("user_1", "bills:");
    assert.equal(cache.get("user_1", "bills:2026-10"), null);
    assert.equal(cache.get("user_1", "bills:2026-11"), null);
    assert.deepEqual(cache.get("user_1", "accounts"), { accs: [] });
  });

  await t.test("ensures immutability through structured clone isolation", () => {
    const cache = new ScreenCache();
    const original = { list: [1, 2, 3] };
    cache.set("user_1", "screen", original);

    const retrieved = cache.get<{ list: number[] }>("user_1", "screen");
    assert.ok(retrieved);
    retrieved.list.push(999);

    const fresh = cache.get<{ list: number[] }>("user_1", "screen");
    assert.deepEqual(fresh?.list, [1, 2, 3]);
  });

  await t.test("allows services to mutate screens with updateUserScreens", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "dashboard", { count: 1 });
    cache.set("user_1", "settings", { theme: "dark" });

    const modified = cache.updateUserScreens<{ count?: number }>("user_1", (key, data) => {
      if (key === "dashboard" && data) {
        data.count = (data.count || 0) + 1;
      }
    });

    assert.equal(modified, true);
    assert.deepEqual(cache.get("user_1", "dashboard"), { count: 2 });
    assert.deepEqual(cache.get("user_1", "settings"), { theme: "dark" });
  });

  await t.test("retrieves screens matching prefix with getScreens", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "bills:2026-10", { m: 10 });
    cache.set("user_1", "bills:2026-11", { m: 11 });
    cache.set("user_1", "accounts", { a: 1 });

    const billsScreens = cache.getScreens("user_1", "bills:");
    assert.equal(billsScreens.length, 2);
    assert.deepEqual(billsScreens.map((s) => s.key).sort(), ["bills:2026-10", "bills:2026-11"]);
  });
});

test("BillsService - Write-Through Bill Payment Status", async (t) => {
  await t.test("updates bill payment status and recomputes summary metrics in cached calendar", () => {
    screenCache.clear();
    const initialCalendar: BillsCalendarData = {
      month: "2026-10",
      bills: [
        {
          id: "bill_1",
          userId: "user_1",
          accountId: "acc_sapphire",
          name: "Chase Sapphire",
          statementAmount: 500,
          minimumAmountDue: 35,
          dueDate: "2026-10-20",
          isPaid: false,
          paidDate: null,
          status: "upcoming",
          daysRemaining: 10,
          autoPayEnabled: false,
          category: "Credit Cards",
          notes: null,
          createdAt: "",
          updatedAt: "",
          paidTransactionIds: [],
        },
        {
          id: "bill_2",
          userId: "user_1",
          accountId: "acc_mortgage",
          name: "Mortgage",
          statementAmount: 2000,
          minimumAmountDue: 2000,
          dueDate: "2026-10-25",
          isPaid: false,
          paidDate: null,
          status: "upcoming",
          daysRemaining: 15,
          autoPayEnabled: false,
          category: "Loans & Mortgages",
          notes: null,
          createdAt: "",
          updatedAt: "",
          paidTransactionIds: [],
        },
      ],
      summary: {
        totalStatementDue: 2500,
        totalMinimumDue: 2035,
        totalPaidThisMonth: 0,
        upcomingCount: 2,
        dueSoonCount: 0,
        overdueCount: 0,
        paidCount: 0,
        nextBillDue: null,
      },
      notificationSettings: {
        id: "notif_1",
        userId: "user_1",
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: "",
        updatedAt: "",
      },
    };

    screenCache.set("user_1", "bills:2026-10", initialCalendar);

    // Write through: Mark bill_1 paid
    const updated = billsService.writeThroughBillStatus(
      "user_1",
      "bill_1",
      true,
      "2026-10-12",
      true,
      ["tx_pay_1"]
    );
    assert.equal(updated, true);

    const reloaded = screenCache.get<BillsCalendarData>("user_1", "bills:2026-10");
    assert.ok(reloaded);
    assert.equal(reloaded.bills[0].isPaid, true);
    assert.equal(reloaded.bills[0].paidDate, "2026-10-12");
    assert.equal(reloaded.bills[0].status, "paid");
    assert.deepEqual(reloaded.bills[0].paidTransactionIds, ["tx_pay_1"]);
    assert.equal(reloaded.bills[0].isGuessedPaid, false);

    // Verify recomputed summary
    assert.equal(reloaded.summary.paidCount, 1);
    assert.equal(reloaded.summary.upcomingCount, 1);
    assert.equal(reloaded.summary.totalPaidThisMonth, 500);
    assert.equal(reloaded.summary.nextBillDue?.id, "bill_2");

    // Write through: Mark bill_1 unpaid again
    billsService.writeThroughBillStatus("user_1", "bill_1", false, null, true, []);
    const unpaidReloaded = screenCache.get<BillsCalendarData>("user_1", "bills:2026-10");
    assert.ok(unpaidReloaded);
    assert.equal(unpaidReloaded.bills[0].isPaid, false);
    assert.equal(unpaidReloaded.bills[0].paidDate, null);
    assert.deepEqual(unpaidReloaded.bills[0].paidTransactionIds, []);
    assert.equal(unpaidReloaded.summary.paidCount, 0);
    assert.equal(unpaidReloaded.summary.totalPaidThisMonth, 0);
  });
});

test("AccountsService - Write-Through Account Renaming Across All Screens", async (t) => {
  await t.test("updates account name in accounts, stats, breakdown, benefits, and bills screens", () => {
    screenCache.clear();

    // 1. Accounts screen
    screenCache.set("user_1", "accounts", {
      accounts: [
        { id: "acc_chase", name: "Old Chase Name", type: "credit" },
        { id: "acc_checking", name: "My Checking", type: "depository" },
      ],
      links: [],
    });

    // 2. Stats screen
    screenCache.set("user_1", "stats", {
      netWorth: 1000,
      accounts: [{ id: "acc_chase", name: "Old Chase Name", type: "credit" }],
    });

    // 3. Breakdown screen
    screenCache.set("user_1", "breakdown:monthly:2026-10", {
      timeframe: "monthly",
      accounts: [{ id: "acc_chase", name: "Old Chase Name", type: "credit" }],
    });

    // 4. Benefits screen
    screenCache.set("user_1", "benefits", {
      cards: [
        {
          account: { id: "acc_chase", name: "Old Chase Name" },
          benefits: [],
        },
      ],
    });

    // 5. Bills screen
    screenCache.set("user_1", "bills:2026-10", {
      bills: [
        {
          id: "b1",
          accountId: "acc_chase",
          account: { id: "acc_chase", name: "Old Chase Name" },
        },
      ],
      summary: {
        nextBillDue: {
          account: { id: "acc_chase", name: "Old Chase Name" },
        },
      },
    });

    // Execute write-through renaming via AccountsService
    const modified = accountsService.writeThroughAccountName("user_1", "acc_chase", "Sapphire Preferred VIP");
    assert.equal(modified, true);

    // Verify all cached screens received the new name
    const accData = screenCache.get<any>("user_1", "accounts");
    assert.equal(accData.accounts[0].name, "Sapphire Preferred VIP");
    assert.equal(accData.accounts[1].name, "My Checking");

    const statsData = screenCache.get<any>("user_1", "stats");
    assert.equal(statsData.accounts[0].name, "Sapphire Preferred VIP");

    const breakdownData = screenCache.get<any>("user_1", "breakdown:monthly:2026-10");
    assert.equal(breakdownData.accounts[0].name, "Sapphire Preferred VIP");

    const benefitsData = screenCache.get<any>("user_1", "benefits");
    assert.equal(benefitsData.cards[0].account.name, "Sapphire Preferred VIP");

    const billsData = screenCache.get<any>("user_1", "bills:2026-10");
    assert.equal(billsData.bills[0].account.name, "Sapphire Preferred VIP");
    assert.equal(billsData.summary.nextBillDue.account.name, "Sapphire Preferred VIP");
  });
});

test("AccountsService - updateAccountName and Caching", async (t) => {
  await t.test("updates DB and writes through screenCache", async () => {
    let dbUpdatedWith: { id: string; name: string } | null = null;
    const mockDb = createMockDb({
      getAccounts: async () => [{ id: "acc_1", name: "Initial Checking", user_id: "user_test" } as any],
      updateAccountName: async (id, userId, name) => {
        dbUpdatedWith = { id, name };
        return { id, name, user_id: userId } as any;
      },
    });

    const service = new AccountsService(mockDb);

    // 1. Initial fetch caches accounts
    const initial = await service.getUserAccountsAndLinks("user_test");
    assert.equal(initial.accounts[0].name, "Initial Checking");

    // 2. Renaming calls DB and updates cache
    const updated = await service.updateAccountName("user_test", "acc_1", "Primary Checking Account");
    assert.equal(updated.name, "Primary Checking Account");
    assert.deepEqual(dbUpdatedWith, { id: "acc_1", name: "Primary Checking Account" });

    // 3. Subsequent fetch serves written-through cached data
    const cachedResult = await service.getUserAccountsAndLinks("user_test");
    assert.equal(cachedResult.accounts[0].name, "Primary Checking Account");
  });
});

test("TransactionsService - Overall vs Filtered Cache Behavior", async (t) => {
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
