import test from "node:test";
import assert from "node:assert/strict";
import { AccountsService } from "./AccountsService";
import { ValidationError } from "@/lib/errors";
import {
  DatabaseAdapter,
  Account,
  PlaidLink,
  FinancialStats,
  CashflowBreakdownData,
} from "@/lib/db/types";
import { BenefitsDashboardData } from "@/lib/benefits/types";
import { BillsCalendarData } from "@/domains/bills/services/BillsService";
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

test("AccountsService - getUserAccountsAndLinks", async (t) => {
  await t.test("retrieves accounts and plaid links scoped to user", async () => {
    const mockAccounts: Account[] = [
      {
        id: "acc_1",
        user_id: "user_test",
        item_id: "link_1",
        name: "Test Checking",
        official_name: "Checking",
        mask: "1234",
        type: "depository",
        subtype: "checking",
        current_balance: 1000,
        available_balance: 1000,
        limit_amount: null,
        iso_currency_code: "USD",
        color_gradient: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ];

    const mockLinks: PlaidLink[] = [
      {
        id: "link_1",
        item_id: "item_1",
        access_token: "tok_1",
        institution_id: "ins_1",
        institution_name: "Chase",
        sync_cursor: null,
        status: "good",
        client_id: "client_1",
        user_id: "user_test",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ];

    const mockDb = createMockDb({
      getAccounts: async ({ userId }) => {
        assert.equal(userId, "user_test");
        return mockAccounts;
      },
      getPlaidLinks: async (userId) => {
        assert.equal(userId, "user_test");
        return mockLinks;
      },
    });

    const service = new AccountsService(mockDb);
    const result = await service.getUserAccountsAndLinks("user_test");

    assert.deepEqual(result.accounts, mockAccounts);
    assert.deepEqual(result.links, mockLinks);
  });
});

test("AccountsService - updateAccountName and write-through persistence", async (t) => {
  await t.test("updates database and writes through to cached accounts screen", async () => {
    let dbUpdated: { id: string; userId: string; name: string } | null = null;
    const initialAccount: Account = {
      id: "acc_1",
      user_id: "user_test",
      item_id: "link_1",
      name: "Original Checking",
      official_name: "Total Checking",
      mask: "1111",
      type: "depository",
      subtype: "checking",
      current_balance: 5000,
      available_balance: 5000,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [initialAccount],
      updateAccountName: async (id, userId, name) => {
        dbUpdated = { id, userId, name };
        return { ...initialAccount, name };
      },
    });

    const service = new AccountsService(mockDb);

    // Initial fetch caches accounts
    const initial = await service.getUserAccountsAndLinks("user_test");
    assert.equal(initial.accounts[0].name, "Original Checking");

    // Perform rename
    const updated = await service.updateAccountName("user_test", "acc_1", "Primary Checking Account");
    assert.equal(updated.name, "Primary Checking Account");
    assert.deepEqual(dbUpdated, { id: "acc_1", userId: "user_test", name: "Primary Checking Account" });

    // Subsequent fetch serves written-through cached data without DB reload
    const cachedResult = await service.getUserAccountsAndLinks("user_test");
    assert.equal(cachedResult.accounts[0].name, "Primary Checking Account");
    assert.equal(cachedResult.accounts[0].mask, "1111");
  });

  await t.test("throws ValidationError when account name is empty or whitespace", async () => {
    const service = new AccountsService(createMockDb());

    await assert.rejects(
      async () => {
        await service.updateAccountName("user_test", "acc_1", "");
      },
      (err: any) => {
        assert.ok(err instanceof ValidationError);
        assert.equal(err.message, "Account name is required and cannot be empty");
        return true;
      }
    );

    await assert.rejects(
      async () => {
        await service.updateAccountName("user_test", "acc_1", "   ");
      },
      (err: any) => {
        assert.ok(err instanceof ValidationError);
        assert.equal(err.message, "Account name is required and cannot be empty");
        return true;
      }
    );
  });
});

test("AccountsService - writeThroughAccountName validates complete screen shapes", async (t) => {
  await t.test("preserves complete typed shapes across accounts, stats, breakdown, benefits, and bills screens", () => {
    const service = new AccountsService(createMockDb());

    // 1. Accounts Screen complete shape
    const completeAccountsData = {
      accounts: [
        {
          id: "acc_chase",
          user_id: "user_test",
          item_id: "link_1",
          name: "Old Chase Name",
          official_name: "Chase Sapphire Preferred Card",
          mask: "1234",
          type: "credit",
          subtype: "credit card",
          current_balance: 1450.5,
          available_balance: 8549.5,
          limit_amount: 10000,
          iso_currency_code: "USD",
          color_gradient: "from-blue-600 to-indigo-700",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "acc_checking",
          user_id: "user_test",
          item_id: "link_1",
          name: "Primary Checking",
          official_name: "Chase Total Checking",
          mask: "5678",
          type: "depository",
          subtype: "checking",
          current_balance: 5200.0,
          available_balance: 5200.0,
          limit_amount: null,
          iso_currency_code: "USD",
          color_gradient: null,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      links: [
        {
          id: "link_1",
          item_id: "item_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: "cursor_abc",
          status: "good",
          client_id: "client_1",
          user_id: "user_test",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    };

    // 2. Stats Screen complete shape
    const completeStatsData: FinancialStats = {
      netWorth: 3749.5,
      totalAssets: 5200.0,
      totalLiabilities: 1450.5,
      cashAssets: 5200.0,
      investmentAssets: 0,
      creditDebt: 1450.5,
      mortgageDebt: 0,
      otherDebt: 0,
      totalSpend: 1250.0,
      totalIncome: 4500.0,
      netCashflow: 3250.0,
      period: "2026-10",
      periodLabel: "October 2026",
      categories: [
        {
          category: "Travel",
          amount: 450.0,
          count: 3,
          percentage: 36,
          highLevelCategory: "TRAVEL",
          icon: "Plane",
        },
      ],
      incomeCategories: [
        {
          category: "Salary",
          amount: 4500.0,
          count: 2,
          percentage: 100,
          highLevelCategory: "INCOME",
          icon: "DollarSign",
        },
      ],
      accounts: [
        {
          accountId: "acc_chase",
          accountName: "Old Chase Name",
          type: "credit",
          subtype: "credit card",
          mask: "1234",
          currentBalance: 1450.5,
          limitAmount: 10000,
          totalSpend: 1250.0,
          colorGradient: "from-blue-600 to-indigo-700",
        },
        {
          accountId: "acc_checking",
          accountName: "Primary Checking",
          type: "depository",
          subtype: "checking",
          mask: "5678",
          currentBalance: 5200.0,
          limitAmount: null,
          totalSpend: 0,
          colorGradient: "from-cyan-400 via-teal-500 to-emerald-500",
        },
      ],
    };

    // 3. Breakdown Screen complete shape
    const completeBreakdownData: CashflowBreakdownData = {
      timeframe: "monthly",
      selectedPeriod: "2026-10",
      periodLabel: "October 2026",
      availableMonths: ["2026-10", "2026-09"],
      availableYears: ["2026"],
      inflow: 4500.0,
      outflow: 1250.0,
      net: 3250.0,
      savingsRate: 72.2,
      isCategoryFiltered: false,
      filteredCategoryName: undefined,
      filteredCategories: undefined,
      isAccountFiltered: false,
      filteredAccountName: undefined,
      filteredAccountIds: undefined,
      categoryShareOfTotal: undefined,
      monthlyAverageOutflow: undefined,
      yoyPaceChangePercent: null,
      comparisonMonths: [
        {
          month: "2026-10",
          label: "Oct",
          fullLabel: "October 2026",
          year: 2026,
          inflow: 4500.0,
          outflow: 1250.0,
          net: 3250.0,
          savingsRate: 72.2,
          txCount: 15,
        },
      ],
      topOutflows: [
        {
          category: "Travel",
          amount: 450.0,
          percentage: 36,
          count: 3,
          subcategories: [],
        },
      ],
      topInflows: [
        {
          category: "Salary",
          amount: 4500.0,
          percentage: 100,
          count: 2,
          subcategories: [],
        },
      ],
      accounts: [
        {
          id: "acc_chase",
          name: "Old Chase Name",
          official_name: "Chase Sapphire Preferred Card",
          mask: "1234",
          type: "credit",
          currentBalance: 1450.5,
        },
        {
          id: "acc_checking",
          name: "Primary Checking",
          official_name: "Chase Total Checking",
          mask: "5678",
          type: "depository",
          currentBalance: 5200.0,
        },
      ],
      allCategories: ["Travel", "Salary"],
      categoriesMeta: {
        Travel: { highLevelCategory: "TRAVEL", icon: "Plane" },
      },
    };

    // 4. Benefits Screen complete shape
    const completeBenefitsData: BenefitsDashboardData = {
      totalRealizedRounded: 250,
      totalTargetRounded: 600,
      realizedPercentage: 42,
      activePerksCount: 3,
      completedPerksCount: 1,
      expiringThisMonthCount: 0,
      lastSyncedAt: "2026-10-12T18:00:00.000Z",
      totalPreviousRealizedRounded: 200,
      totalPreviousTargetRounded: 600,
      previousCompletedCount: 1,
      cards: [
        {
          account: {
            id: "acc_chase",
            name: "Old Chase Name",
            officialName: "Chase Sapphire Preferred Card",
            mask: "1234",
            colorGradient: "from-blue-600 to-indigo-700",
          },
          cardConfig: {
            id: "chase_sapphire_preferred",
            name: "Chase Sapphire Preferred®",
            shortName: "Sapphire Preferred",
            matchNames: ["sapphire", "chase sapphire"],
            cardGradient: "from-blue-600 to-indigo-700",
            cardNetwork: "visa",
            benefits: [],
          },
          benefits: [
            {
              rule: {
                id: "csp_hotel_credit",
                name: "$50 Annual Ultimate Rewards Hotel Credit",
                period: "yearly",
                limit: 50,
                type: "credit",
                rewardDescription: "$50 Annual Hotel Credit",
                criteria: { highLevelCategories: ["TRAVEL"] },
              },
              spentAmount: 50,
              spentAmountRounded: 50,
              limitRounded: 50,
              remainingAmountRounded: 0,
              percentage: 100,
              status: "completed",
              periodStart: "2026-01-01",
              periodEnd: "2026-12-31",
              periodLabel: "2026",
              daysRemaining: 80,
              isOneTime: false,
            },
          ],
          previousBenefits: [],
          totalRealizedRounded: 50,
          totalLimitRounded: 50,
        },
      ],
    };

    // 5. Bills Screen complete shape
    const completeBillsData: BillsCalendarData = {
      month: "2026-10",
      bills: [
        {
          id: "bill_csp",
          userId: "user_test",
          accountId: "acc_chase",
          name: "Chase Sapphire Preferred",
          statementAmount: 1450.5,
          minimumAmountDue: 35.0,
          dueDate: "2026-10-25",
          isPaid: false,
          paidDate: null,
          status: "upcoming",
          daysRemaining: 13,
          autoPayEnabled: true,
          category: "Credit Cards",
          notes: "Auto-pay enabled",
          createdAt: "2026-10-01T00:00:00.000Z",
          updatedAt: "2026-10-01T00:00:00.000Z",
          paidTransactionIds: [],
          isGuessedPaid: false,
          isPaidOverridden: false,
          account: {
            id: "acc_chase",
            name: "Old Chase Name",
            official_name: "Chase Sapphire Preferred Card",
            mask: "1234",
            type: "credit",
            subtype: "credit card",
            colorGradient: "from-blue-600 to-indigo-700",
          },
        },
      ],
      summary: {
        totalStatementDue: 1450.5,
        totalMinimumDue: 35.0,
        totalPaidThisMonth: 0,
        upcomingCount: 1,
        dueSoonCount: 0,
        overdueCount: 0,
        paidCount: 0,
        nextBillDue: {
          id: "bill_csp",
          userId: "user_test",
          accountId: "acc_chase",
          name: "Chase Sapphire Preferred",
          statementAmount: 1450.5,
          minimumAmountDue: 35.0,
          dueDate: "2026-10-25",
          isPaid: false,
          paidDate: null,
          status: "upcoming",
          daysRemaining: 13,
          autoPayEnabled: true,
          category: "Credit Cards",
          notes: "Auto-pay enabled",
          createdAt: "2026-10-01T00:00:00.000Z",
          updatedAt: "2026-10-01T00:00:00.000Z",
          paidTransactionIds: [],
          isGuessedPaid: false,
          isPaidOverridden: false,
          account: {
            id: "acc_chase",
            name: "Old Chase Name",
            official_name: "Chase Sapphire Preferred Card",
            mask: "1234",
            type: "credit",
            subtype: "credit card",
            colorGradient: "from-blue-600 to-indigo-700",
          },
        },
      },
      notificationSettings: {
        id: "notif_settings_1",
        userId: "user_test",
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
      },
    };

    // Pre-populate screenCache with all 5 screens
    screenCache.set("user_test", "accounts", completeAccountsData);
    screenCache.set("user_test", "stats", completeStatsData);
    screenCache.set("user_test", "breakdown:monthly:2026-10", completeBreakdownData);
    screenCache.set("user_test", "benefits", completeBenefitsData);
    screenCache.set("user_test", "bills:2026-10", completeBillsData);

    // Execute write-through
    const modified = service.writeThroughAccountName("user_test", "acc_chase", "Sapphire Preferred VIP");
    assert.equal(modified, true);

    // 1. Verify "accounts" screen shape and values
    const cachedAccounts = screenCache.get<typeof completeAccountsData>("user_test", "accounts");
    assert.ok(cachedAccounts);
    assert.equal(cachedAccounts.accounts[0].name, "Sapphire Preferred VIP");
    assert.equal(cachedAccounts.accounts[0].official_name, "Chase Sapphire Preferred Card");
    assert.equal(cachedAccounts.accounts[0].current_balance, 1450.5);
    assert.equal(cachedAccounts.accounts[1].name, "Primary Checking");
    assert.equal(cachedAccounts.links[0].institution_name, "Chase");

    // 2. Verify "stats" screen shape and values
    const cachedStats = screenCache.get<FinancialStats>("user_test", "stats");
    assert.ok(cachedStats);
    assert.equal(cachedStats.accounts[0].accountName, "Sapphire Preferred VIP");
    assert.equal(cachedStats.accounts[0].currentBalance, 1450.5);
    assert.equal(cachedStats.accounts[1].accountName, "Primary Checking");
    assert.equal(cachedStats.netWorth, 3749.5);
    assert.equal(cachedStats.totalSpend, 1250.0);
    assert.equal(cachedStats.categories[0].highLevelCategory, "TRAVEL");
    assert.equal(cachedStats.incomeCategories?.[0].highLevelCategory, "INCOME");

    // 3. Verify "breakdown:monthly:2026-10" screen shape and values
    const cachedBreakdown = screenCache.get<CashflowBreakdownData>("user_test", "breakdown:monthly:2026-10");
    assert.ok(cachedBreakdown);
    assert.equal(cachedBreakdown.accounts[0].name, "Sapphire Preferred VIP");
    assert.equal(cachedBreakdown.accounts[0].mask, "1234");
    assert.equal(cachedBreakdown.accounts[1].name, "Primary Checking");
    assert.equal(cachedBreakdown.inflow, 4500.0);
    assert.equal(cachedBreakdown.outflow, 1250.0);
    assert.equal(cachedBreakdown.savingsRate, 72.2);
    assert.equal(cachedBreakdown.comparisonMonths[0].month, "2026-10");
    assert.equal(cachedBreakdown.categoriesMeta?.Travel.icon, "Plane");

    // 4. Verify "benefits" screen shape and values
    const cachedBenefits = screenCache.get<BenefitsDashboardData>("user_test", "benefits");
    assert.ok(cachedBenefits);
    assert.equal(cachedBenefits.cards[0].account.name, "Sapphire Preferred VIP");
    assert.equal(cachedBenefits.cards[0].account.mask, "1234");
    assert.equal(cachedBenefits.cards[0].cardConfig.id, "chase_sapphire_preferred");
    assert.equal(cachedBenefits.cards[0].benefits[0].spentAmount, 50);
    assert.equal(cachedBenefits.totalRealizedRounded, 250);

    // 5. Verify "bills:2026-10" screen shape and values
    const cachedBills = screenCache.get<BillsCalendarData>("user_test", "bills:2026-10");
    assert.ok(cachedBills);
    assert.equal(cachedBills.bills[0].account?.name, "Sapphire Preferred VIP");
    assert.equal(cachedBills.bills[0].statementAmount, 1450.5);
    assert.equal(cachedBills.summary.nextBillDue?.account?.name, "Sapphire Preferred VIP");
    assert.equal(cachedBills.summary.totalStatementDue, 1450.5);
    assert.equal(cachedBills.notificationSettings.leadDays, 3);
  });
});
