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
  });
});
