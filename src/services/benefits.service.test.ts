import test from "node:test";
import assert from "node:assert/strict";
import { BenefitsService } from "./benefits.service";
import {
  DatabaseAdapter,
  Account,
  AccountBenefitStateRecord,
  UpsertAccountBenefitStateInput,
  Transaction,
} from "@/lib/db/types";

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
    upsertAccountBenefitState: async (s: UpsertAccountBenefitStateInput) =>
      ({
        id: "state_1",
        account_id: s.account_id,
        benefit_id: s.benefit_id,
        period_start: String(s.period_start),
        period_end: String(s.period_end),
        spent_amount: s.spent_amount,
        last_transaction_date_applied: s.last_transaction_date_applied ?? null,
        updated_at: new Date().toISOString(),
      } as AccountBenefitStateRecord),
    deleteAccountBenefitStates: async () => {},
    getTransactionsForAccount: async () => [],
    getLatestTransactionForAccount: async () => null,
    getEarliestTransactionForAccount: async () => null,
    ...overrides,
  };
}

test("BenefitsService - Service Layer Orchestration", async (t) => {
  const referenceNow = new Date("2026-10-03T12:00:00.000Z");

  await t.test("checkUserBenefitsNeedReload checks accounts and compares timestamps via DB adapter", async () => {
    const mockAccount: Account = {
      id: "acc_gold",
      user_id: "user_1",
      item_id: "link_1",
      name: "American Express Gold Card",
      official_name: "American Express Gold Card",
      mask: "1001",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 5000,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const mockStates: AccountBenefitStateRecord[] = [
      {
        id: "state_1",
        account_id: "acc_gold",
        benefit_id: "amex_gold_dining",
        period_start: "2026-10-01T00:00:00.000Z",
        period_end: "2026-10-31T23:59:59.999Z",
        spent_amount: 0,
        last_transaction_date_applied: "2026-10-01",
        updated_at: "2026-10-02T10:00:00.000Z",
      },
    ];

    // Case 1: Transaction is newer than benefit state -> should reload
    const mockTxNewer: Transaction = {
      id: "tx_grubhub",
      account_id: "acc_gold",
      amount: 15,
      date: "2026-10-03",
      authorized_date: null,
      name: "Grubhub",
      merchant_name: "Grubhub",
      category: "FOOD_AND_DRINK",
      category_detailed: "FOOD_AND_DRINK_RESTAURANTS",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-03T11:00:00.000Z",
      updated_at: "2026-10-03T11:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockAccount],
      getAccountBenefitStates: async () => mockStates,
      getLatestTransactionForAccount: async () => mockTxNewer,
    });

    const service = new BenefitsService(mockDb);
    const result = await service.checkUserBenefitsNeedReload("user_1", referenceNow);

    assert.equal(result.shouldReload, true);
    assert.equal(result.accountsToReload.length, 1);
    assert.equal(result.accountsToReload[0].id, "acc_gold");
  });

  await t.test("checkAndReloadUserBenefits triggers evaluateAllUserBenefits when reload needed", async () => {
    let evaluationCalled = false;
    let savedBenefitState: UpsertAccountBenefitStateInput | null = null;

    const mockAccount: Account = {
      id: "acc_gold",
      user_id: "user_1",
      item_id: "link_1",
      name: "American Express Gold Card",
      official_name: "American Express Gold Card",
      mask: "1001",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 5000,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const mockTx: Transaction = {
      id: "tx_dining",
      account_id: "acc_gold",
      amount: 10,
      date: "2026-10-02",
      authorized_date: null,
      name: "Cheesecake Factory",
      merchant_name: "The Cheesecake Factory",
      category: "FOOD_AND_DRINK",
      category_detailed: "FOOD_AND_DRINK_RESTAURANTS",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-03T01:00:00.000Z",
      updated_at: "2026-10-03T01:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockAccount],
      getAccountBenefitStates: async () => [], // No states yet -> needs reload
      getLatestTransactionForAccount: async () => mockTx,
      getTransactionsForAccount: async () => {
        evaluationCalled = true;
        return [mockTx];
      },
      upsertAccountBenefitState: async (input) => {
        if (input.benefit_id === "amex_gold_dining") {
          savedBenefitState = input;
        }
        return {
          id: "state_saved",
          account_id: input.account_id,
          benefit_id: input.benefit_id,
          period_start: String(input.period_start),
          period_end: String(input.period_end),
          spent_amount: input.spent_amount,
          last_transaction_date_applied: input.last_transaction_date_applied ?? null,
          updated_at: new Date().toISOString(),
        };
      },
    });

    const service = new BenefitsService(mockDb);
    const reloadResult = await service.checkAndReloadUserBenefits("user_1", referenceNow);

    assert.equal(reloadResult.checked, true);
    assert.equal(reloadResult.reloaded, true);
    assert.deepEqual(reloadResult.reloadedAccountIds, ["acc_gold"]);
    assert.equal(evaluationCalled, true);
    assert.ok(savedBenefitState);
    assert.equal((savedBenefitState as UpsertAccountBenefitStateInput).spent_amount, 10);
  });

  await t.test("getEvaluatedBenefitsDashboard formats cards and totals correctly", async () => {
    const mockAccount: Account = {
      id: "acc_gold",
      user_id: "user_1",
      item_id: "link_1",
      name: "American Express Gold Card",
      official_name: "American Express Gold Card",
      mask: "1001",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 5000,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const mockStates: AccountBenefitStateRecord[] = [
      {
        id: "s1",
        account_id: "acc_gold",
        benefit_id: "amex_gold_dining",
        period_start: "2026-10-01T00:00:00.000Z",
        period_end: "2026-10-31T23:59:59.999Z",
        spent_amount: 10,
        last_transaction_date_applied: "2026-10-02",
        updated_at: "2026-10-02T12:00:00.000Z",
      },
    ];

    const mockDb = createMockDb({
      getAccounts: async () => [mockAccount],
      getAccountBenefitStatesByUser: async () => mockStates,
      getTransactionsForAccount: async () => [],
    });

    const service = new BenefitsService(mockDb);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    assert.equal(dashboard.cards.length, 1);
    assert.equal(dashboard.cards[0].account.id, "acc_gold");
    assert.ok(dashboard.totalTargetRounded > 0);
    assert.equal(dashboard.lastSyncedAt, "2026-10-02");

    // Amex Gold welcome offer (180 days) is expired for account created Jan 1 (275 days ago)
    const activeWelcome = dashboard.cards[0].benefits.find((b) => b.rule.type === "signup_bonus");
    assert.equal(activeWelcome, undefined, "Expired welcome offer should not be in active benefits");
    const prevWelcome = dashboard.cards[0].previousBenefits.find((b) => b.rule.type === "signup_bonus");
    assert.ok(prevWelcome, "Expired welcome offer should be present in previousBenefits");
    assert.equal(prevWelcome.status, "expired");
  });

  await t.test("omits expired signup bonus for CSR when oldest transaction is older than 90 days", async () => {
    const mockCsrAccount: Account = {
      id: "acc_csr",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "4321",
      type: "credit",
      subtype: "credit card",
      current_balance: 1200,
      available_balance: 10000,
      limit_amount: 15000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-10-01T00:00:00.000Z", // Linked recently
      updated_at: "2026-10-01T00:00:00.000Z",
    };

    // Oldest transaction is from 200 days ago (Plaid fetched 365 days)
    const oldTx: Transaction = {
      id: "tx_old_flight",
      account_id: "acc_csr",
      amount: 450,
      date: "2026-03-15", // ~202 days before referenceNow (2026-10-03)
      authorized_date: null,
      name: "United Airlines",
      merchant_name: "United Airlines",
      category: "TRAVEL",
      category_detailed: "TRAVEL_FLIGHTS",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-03-15T12:00:00.000Z",
      updated_at: "2026-03-15T12:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCsrAccount],
      getAccountBenefitStatesByUser: async () => [],
      getTransactionsForAccount: async () => [oldTx],
    });

    const service = new BenefitsService(mockDb);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    assert.equal(dashboard.cards.length, 1);
    const card = dashboard.cards[0];

    // CSR welcome bonus requires $4,000 spend in 90 days.
    // Since oldest transaction was 200 days ago, bonus is expired and must not be in active benefits.
    const activeWelcome = card.benefits.find((b) => b.rule.id === "csr_welcome");
    assert.equal(activeWelcome, undefined, "Old CSR welcome bonus should not be in active benefits");

    // The active cardLimit must not include the $4,000 welcome bonus spend goal
    // CSR has $300 travel + $500 the edit + $250 select hotel + $300 dining ($150 semiannual) + $300 stubhub ($150 semiannual) + $120 lyft + $180 doordash food + $240 doordash grocery + $120 global entry
    const welcomeInLimit = card.benefits.some((b) => b.limitRounded === 4000);
    assert.equal(welcomeInLimit, false);

    // It should be archived in previousBenefits
    const prevWelcome = card.previousBenefits.find((b) => b.rule.id === "csr_welcome");
    assert.ok(prevWelcome, "Expired CSR welcome bonus should be in previousBenefits");
    assert.equal(prevWelcome.periodLabel, "Welcome Offer");
  });

  await t.test("keeps signup bonus active for genuinely new CSR card with recent oldest transaction", async () => {
    const mockCsrAccount: Account = {
      id: "acc_csr_new",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "9876",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 10000,
      limit_amount: 15000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-09-20T00:00:00.000Z", // Linked 13 days ago
      updated_at: "2026-09-20T00:00:00.000Z",
    };

    // Oldest transaction is from 10 days ago (September 23, 2026)
    const recentTx: Transaction = {
      id: "tx_first_purchase",
      account_id: "acc_csr_new",
      amount: 120,
      date: "2026-09-23", // 10 days before Oct 3
      authorized_date: null,
      name: "Dinner Restaurant",
      merchant_name: "Restaurant",
      category: "FOOD_AND_DRINK",
      category_detailed: "FOOD_AND_DRINK_RESTAURANTS",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-09-23T12:00:00.000Z",
      updated_at: "2026-09-23T12:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCsrAccount],
      getAccountBenefitStatesByUser: async () => [],
      getTransactionsForAccount: async () => [recentTx],
    });

    const service = new BenefitsService(mockDb);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    assert.equal(dashboard.cards.length, 1);
    const card = dashboard.cards[0];

    const activeWelcome = card.benefits.find((b) => b.rule.id === "csr_welcome");
    assert.ok(activeWelcome, "Recent CSR card should have active welcome bonus");
    assert.equal(activeWelcome.status, "active");
    assert.equal(activeWelcome.limitRounded, 4000);
    assert.ok(activeWelcome.daysRemaining > 0);
    assert.ok(activeWelcome.dailyPaceNeededRounded! > 0);
    // Period start should be anchored to the earliest transaction date
    assert.equal(activeWelcome.periodStart.startsWith("2026-09-23"), true);
  });

  await t.test("keeps signup bonus active for newly linked card with 0 transactions", async () => {
    const mockCsrAccount: Account = {
      id: "acc_csr_brand_new",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "5555",
      type: "credit",
      subtype: "credit card",
      current_balance: 0,
      available_balance: 10000,
      limit_amount: 15000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-10-02T00:00:00.000Z", // Linked 1 day ago
      updated_at: "2026-10-02T00:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCsrAccount],
      getAccountBenefitStatesByUser: async () => [],
      getTransactionsForAccount: async () => [], // 0 transactions
    });

    const service = new BenefitsService(mockDb);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    assert.equal(dashboard.cards.length, 1);
    const card = dashboard.cards[0];

    const activeWelcome = card.benefits.find((b) => b.rule.id === "csr_welcome");
    assert.ok(activeWelcome, "Brand new card with 0 transactions should have active welcome bonus");
    assert.equal(activeWelcome.status, "active");
    assert.equal(activeWelcome.spentAmountRounded, 0);
    assert.equal(activeWelcome.periodStart.startsWith("2026-10-02"), true);
  });

  await t.test("evaluateAccountBenefits persists status: 'expired' in DB for signup bonuses on older accounts", async () => {
    let savedWelcomeState: UpsertAccountBenefitStateInput | null = null;

    const mockCsrAccount: Account = {
      id: "acc_csr_old",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "1234",
      type: "credit",
      subtype: "credit card",
      current_balance: 100,
      available_balance: 10000,
      limit_amount: 15000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-10-01T00:00:00.000Z",
      updated_at: "2026-10-01T00:00:00.000Z",
    };

    const oldTx: Transaction = {
      id: "tx_old",
      account_id: "acc_csr_old",
      amount: 100,
      date: "2026-03-01", // ~216 days ago (> 90 days)
      authorized_date: null,
      name: "Old Purchase",
      merchant_name: "Merchant",
      category: "SHOPPING",
      category_detailed: "SHOPPING_RETAIL",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-03-01T12:00:00.000Z",
      updated_at: "2026-03-01T12:00:00.000Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCsrAccount],
      getEarliestTransactionForAccount: async () => oldTx,
      getTransactionsForAccount: async () => [oldTx],
      upsertAccountBenefitState: async (input) => {
        if (input.benefit_id === "csr_welcome") {
          savedWelcomeState = input;
        }
        return {
          id: "state_csr",
          account_id: input.account_id,
          benefit_id: input.benefit_id,
          period_start: String(input.period_start),
          period_end: String(input.period_end),
          spent_amount: input.spent_amount,
          status: input.status ?? "active",
          last_transaction_date_applied: input.last_transaction_date_applied ?? null,
          updated_at: new Date().toISOString(),
        };
      },
    });

    const service = new BenefitsService(mockDb);
    await service.evaluateAccountBenefits({
      id: "acc_csr_old",
      name: "Chase Sapphire Reserve",
      createdAt: "2026-10-01T00:00:00.000Z",
    }, referenceNow);

    assert.ok(savedWelcomeState, "Welcome bonus state should be saved");
    assert.equal((savedWelcomeState as UpsertAccountBenefitStateInput).status, "expired");
  });
});

