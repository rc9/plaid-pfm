import { describe, it, expect, vi, beforeEach } from "vitest";
import { BenefitsService } from "./BenefitsService";
import type { BenefitRepositoryPort } from "../ports/BenefitRepositoryPort";
import {
  Account,
  AccountBenefitStateRecord,
  UpsertAccountBenefitStateInput,
  Transaction,
} from "@/lib/db/types";
import { screenCache } from "@/lib/cache/screen-cache";
import * as evaluator from "@/lib/benefits/evaluator";

beforeEach(() => {
  screenCache.clear();
});

function createMockBenefitRepository(overrides: Partial<BenefitRepositoryPort> = {}): BenefitRepositoryPort {
  return {
    getAccounts: vi.fn().mockResolvedValue([]),
    getAccount: vi.fn().mockResolvedValue(null),
    getTransactionsForAccount: vi.fn().mockResolvedValue([]),
    getEarliestTransactionForAccount: vi.fn().mockResolvedValue(null),
    getLatestTransactionForAccount: vi.fn().mockResolvedValue(null),
    getAccountBenefitStates: vi.fn().mockResolvedValue([]),
    getAccountBenefitStatesByUser: vi.fn().mockResolvedValue([]),
    getAccountBenefitState: vi.fn().mockResolvedValue(null),
    upsertAccountBenefitState: vi.fn().mockImplementation(async (s: UpsertAccountBenefitStateInput) => ({
      id: "state_1",
      account_id: s.account_id,
      benefit_id: s.benefit_id,
      period_start: String(s.period_start),
      period_end: String(s.period_end),
      spent_amount: s.spent_amount,
      status: s.status ?? "active",
      last_transaction_date_applied: s.last_transaction_date_applied ?? null,
      updated_at: new Date().toISOString(),
    } as AccountBenefitStateRecord)),
    deleteAccountBenefitStates: vi.fn().mockResolvedValue(undefined),
    getBenefitPeriodSnapshots: vi.fn().mockResolvedValue([]),
    getBenefitPeriodSnapshotsByUser: vi.fn().mockResolvedValue([]),
    saveBenefitPeriodSnapshots: vi.fn().mockResolvedValue(undefined),
    deleteBenefitPeriodSnapshots: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("BenefitsService - Service Layer Orchestration", () => {
  const referenceNow = new Date("2026-10-03T12:00:00.000Z");

  it("checkUserBenefitsNeedReload checks accounts and compares timestamps via DB adapter", async () => {
    const mockAccount: Account = {
      id: "acc_gold",
      plaid_account_id: "acc_gold",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockAccount]),
      getAccountBenefitStates: vi.fn().mockResolvedValue(mockStates),
      getLatestTransactionForAccount: vi.fn().mockResolvedValue(mockTxNewer),
    });

    const service = new BenefitsService(mockRepo);
    const result = await service.checkUserBenefitsNeedReload("user_1", referenceNow);

    expect(result.shouldReload).toBe(true);
    expect(result.accountsToReload.length).toBe(1);
    expect(result.accountsToReload[0].id).toBe("acc_gold");
  });

  it("checkAndReloadUserBenefits triggers evaluateAllUserBenefits when reload needed", async () => {
    let evaluationCalled = false;
    let savedBenefitState: UpsertAccountBenefitStateInput | null = null;

    const mockAccount: Account = {
      id: "acc_gold",
      plaid_account_id: "acc_gold",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockAccount]),
      getAccountBenefitStates: vi.fn().mockResolvedValue([]), // No states yet -> needs reload
      getLatestTransactionForAccount: vi.fn().mockResolvedValue(mockTx),
      getTransactionsForAccount: vi.fn().mockImplementation(async () => {
        evaluationCalled = true;
        return [mockTx];
      }),
      upsertAccountBenefitState: vi.fn().mockImplementation(async (input) => {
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
      }),
    });

    const service = new BenefitsService(mockRepo);
    const reloadResult = await service.checkAndReloadUserBenefits("user_1", referenceNow);

    expect(reloadResult.checked).toBe(true);
    expect(reloadResult.reloaded).toBe(true);
    expect(reloadResult.reloadedAccountIds).toEqual(["acc_gold"]);
    expect(evaluationCalled).toBe(true);
    expect(savedBenefitState).toBeDefined();
    expect((savedBenefitState as unknown as UpsertAccountBenefitStateInput).spent_amount).toBe(10);
  });

  it("getEvaluatedBenefitsDashboard formats cards and totals correctly", async () => {
    const mockAccount: Account = {
      id: "acc_gold",
      plaid_account_id: "acc_gold",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue(mockStates),
      getTransactionsForAccount: vi.fn().mockResolvedValue([]),
    });

    const service = new BenefitsService(mockRepo);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    expect(dashboard.cards.length).toBe(1);
    expect(dashboard.cards[0].account.id).toBe("acc_gold");
    expect(dashboard.totalTargetRounded).toBeGreaterThan(0);
    expect(dashboard.lastSyncedAt).toBe("2026-10-02");
  });

  it("omits expired signup bonus for United Club when oldest transaction is older than 90 days", async () => {
    const mockClubAccount: Account = {
      id: "acc_club",
      plaid_account_id: "acc_club",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase United Club℠ Infinite Card",
      official_name: "Chase United Club℠ Infinite Card",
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
      account_id: "acc_club",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockClubAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue([]),
      getTransactionsForAccount: vi.fn().mockResolvedValue([oldTx]),
    });

    const service = new BenefitsService(mockRepo);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    expect(dashboard.cards.length).toBe(1);
    const card = dashboard.cards[0];

    const activeWelcome = card.benefits.find((b) => b.rule.id === "club_welcome");
    expect(activeWelcome).toBeUndefined();

    const welcomeInLimit = card.benefits.some((b) => b.limitRounded === 5000);
    expect(welcomeInLimit).toBe(false);

    const prevWelcome = card.previousBenefits.find((b) => b.rule.id === "club_welcome");
    expect(prevWelcome).toBeDefined();
    expect(prevWelcome!.periodLabel).toBe("Welcome Offer");
  });

  it("keeps signup bonus active for genuinely new United Club card with recent oldest transaction", async () => {
    const mockClubAccount: Account = {
      id: "acc_club_new",
      plaid_account_id: "acc_club_new",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase United Club℠ Infinite Card",
      official_name: "Chase United Club℠ Infinite Card",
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
      account_id: "acc_club_new",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockClubAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue([]),
      getTransactionsForAccount: vi.fn().mockResolvedValue([recentTx]),
    });

    const service = new BenefitsService(mockRepo);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    expect(dashboard.cards.length).toBe(1);
    const card = dashboard.cards[0];

    const activeWelcome = card.benefits.find((b) => b.rule.id === "club_welcome");
    expect(activeWelcome).toBeDefined();
    expect(activeWelcome!.status).toBe("active");
    expect(activeWelcome!.limitRounded).toBe(5000);
    expect(activeWelcome!.daysRemaining).toBeGreaterThan(0);
    expect(activeWelcome!.dailyPaceNeededRounded!).toBeGreaterThan(0);
    expect(activeWelcome!.periodStart.startsWith("2026-09-23")).toBe(true);
  });

  it("keeps signup bonus active for newly linked card with 0 transactions", async () => {
    const mockClubAccount: Account = {
      id: "acc_club_brand_new",
      plaid_account_id: "acc_club_brand_new",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase United Club℠ Infinite Card",
      official_name: "Chase United Club℠ Infinite Card",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockClubAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue([]),
      getTransactionsForAccount: vi.fn().mockResolvedValue([]), // 0 transactions
    });

    const service = new BenefitsService(mockRepo);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_1", referenceNow);

    expect(dashboard.cards.length).toBe(1);
    const card = dashboard.cards[0];

    const activeWelcome = card.benefits.find((b) => b.rule.id === "club_welcome");
    expect(activeWelcome).toBeDefined();
    expect(activeWelcome!.status).toBe("active");
    expect(activeWelcome!.spentAmountRounded).toBe(0);
    expect(activeWelcome!.periodStart.startsWith("2026-10-02")).toBe(true);
  });

  it("evaluateAccountBenefits persists status: 'expired' in DB for signup bonuses on older accounts", async () => {
    let savedWelcomeState: UpsertAccountBenefitStateInput | null = null;

    const mockClubAccount: Account = {
      id: "acc_club_old",
      plaid_account_id: "acc_club_old",
      user_id: "user_1",
      item_id: "link_1",
      name: "Chase United Club℠ Infinite Card",
      official_name: "Chase United Club℠ Infinite Card",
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
      account_id: "acc_club_old",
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

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockClubAccount]),
      getEarliestTransactionForAccount: vi.fn().mockResolvedValue(oldTx),
      getTransactionsForAccount: vi.fn().mockResolvedValue([oldTx]),
      upsertAccountBenefitState: vi.fn().mockImplementation(async (input) => {
        if (input.benefit_id === "club_welcome") {
          savedWelcomeState = input;
        }
        return {
          id: "state_club",
          account_id: input.account_id,
          benefit_id: input.benefit_id,
          period_start: String(input.period_start),
          period_end: String(input.period_end),
          spent_amount: input.spent_amount,
          status: input.status ?? "active",
          last_transaction_date_applied: input.last_transaction_date_applied ?? null,
          updated_at: new Date().toISOString(),
        };
      }),
    });

    const service = new BenefitsService(mockRepo);
    await service.evaluateAccountBenefits({
      id: "acc_club_old",
      name: "Chase United Club℠ Infinite Card",
      createdAt: "2026-10-01T00:00:00.000Z",
    }, referenceNow);

    expect(savedWelcomeState).toBeDefined();
    expect((savedWelcomeState as unknown as UpsertAccountBenefitStateInput).status).toBe("expired");
  });

  it("evaluates rebate credits from negative statement credits and positive rebates, capping at limit", async () => {
    let savedBenefitState: UpsertAccountBenefitStateInput | null = null;

    const mockCsrAccount: Account = {
      id: "acc_csr",
      plaid_account_id: "acc_csr",
      user_id: "user_csr",
      item_id: "link_csr",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "9999",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 9500,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    // Travel credit is limit $300.
    // Tx 1: statement credit of -$200 (credit to account)
    // Tx 2: statement credit of -$150 (credit to account)
    // Sum = $350, capped at $300 limit!
    const tx1: Transaction = {
      id: "tx_rebate_1",
      account_id: "acc_csr",
      amount: -200, // statement credit
      date: "2026-05-10",
      authorized_date: null,
      name: "TRAVEL CREDIT $300 ANNUAL",
      merchant_name: null,
      category: "TRAVEL",
      category_detailed: null,
      pending: false,
      payment_channel: "other",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-05-10T12:00:00.000Z",
      updated_at: "2026-05-10T12:00:00.000Z",
    };

    const tx2: Transaction = {
      id: "tx_rebate_2",
      account_id: "acc_csr",
      amount: 150, // positive rebate deposit format
      date: "2026-06-15",
      authorized_date: null,
      name: "AIRLINE REBATE REFUND",
      merchant_name: null,
      category: "TRAVEL",
      category_detailed: null,
      pending: false,
      payment_channel: "other",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-06-15T12:00:00.000Z",
      updated_at: "2026-06-15T12:00:00.000Z",
    };

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockCsrAccount]),
      getTransactionsForAccount: vi.fn().mockResolvedValue([tx1, tx2]),
      upsertAccountBenefitState: vi.fn().mockImplementation(async (input) => {
        if (input.benefit_id === "csr_travel_credit") {
          savedBenefitState = input;
        }
        return {
          id: "state_csr",
          ...input,
          updated_at: new Date().toISOString(),
        } as any;
      }),
    });

    const service = new BenefitsService(mockRepo);
    await service.evaluateAccountBenefits({
      id: "acc_csr",
      name: "Chase Sapphire Reserve",
      createdAt: "2026-01-01T00:00:00.000Z",
    }, referenceNow);

    expect(savedBenefitState).toBeDefined();
    // Realized amount capped at $300 limit (never states > limit like $350/$300)
    expect((savedBenefitState as unknown as UpsertAccountBenefitStateInput).spent_amount).toBe(300);
    expect((savedBenefitState as unknown as UpsertAccountBenefitStateInput).status).toBe("completed");
  });

  it("never states more than the max credit limit in getEvaluatedBenefitsDashboard (no $21/$10)", async () => {
    const mockCsrAccount: Account = {
      id: "acc_csr",
      plaid_account_id: "acc_csr",
      user_id: "user_csr",
      item_id: "link_csr",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "9999",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 9500,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    // Stored state has spent_amount 21 for a $10 limit perk (or $15 food perk)
    const mockStates: AccountBenefitStateRecord[] = [
      {
        id: "state_lyft",
        account_id: "acc_csr",
        benefit_id: "csr_lyft", // limit 10
        period_start: "2026-10-01T00:00:00.000Z",
        period_end: "2026-10-31T23:59:59.999Z",
        spent_amount: 21, // Over limit
        last_transaction_date_applied: "2026-10-02",
        updated_at: "2026-10-02T12:00:00.000Z",
      },
    ];

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockCsrAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue(mockStates),
      getTransactionsForAccount: vi.fn().mockResolvedValue([]),
    });

    const service = new BenefitsService(mockRepo);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_csr", referenceNow);

    const lyftBenefit = dashboard.cards[0].benefits.find((b) => b.rule.id === "csr_lyft");
    expect(lyftBenefit).toBeDefined();
    // Cap at limit so no $21 / $10
    expect(lyftBenefit!.spentAmount).toBe(10);
    expect(lyftBenefit!.spentAmountRounded).toBe(10);
    expect(lyftBenefit!.limitRounded).toBe(10);
    expect(lyftBenefit!.remainingAmountRounded).toBe(0);
    expect(lyftBenefit!.percentage).toBe(100);
  });

  it("skips benefits evaluation for non-credit accounts to reduce search space", async () => {
    const mockRepo = createMockBenefitRepository();
    const service = new BenefitsService(mockRepo);

    await service.evaluateAccountBenefits({
      id: "acc_checking",
      name: "Checking Account",
      officialName: "Premier Checking",
      type: "depository",
      subtype: "checking",
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    expect(mockRepo.getEarliestTransactionForAccount).not.toHaveBeenCalled();
    expect(mockRepo.getTransactionsForAccount).not.toHaveBeenCalled();
    expect(mockRepo.upsertAccountBenefitState).not.toHaveBeenCalled();
  });

  it("short-circuits evaluation in evaluateAccountBenefits once limit is reached", async () => {
    const mockGoldAccount: Account = {
      id: "acc_gold",
      plaid_account_id: "acc_gold",
      user_id: "user_gold",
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

    // Many matching Grubhub transactions, but limit is $10
    const txs: Transaction[] = [
      {
        id: "tx_1",
        account_id: "acc_gold",
        amount: 10,
        date: "2026-10-02",
        authorized_date: null,
        name: "Grubhub Order 1",
        merchant_name: "Grubhub",
        category: "Food and Drink",
        category_detailed: "Restaurants",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-10-02T10:00:00.000Z",
        updated_at: "2026-10-02T10:00:00.000Z",
      },
      {
        id: "tx_2",
        account_id: "acc_gold",
        amount: 15,
        date: "2026-10-05",
        authorized_date: null,
        name: "Grubhub Order 2",
        merchant_name: "Grubhub",
        category: "Food and Drink",
        category_detailed: "Restaurants",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-10-05T10:00:00.000Z",
        updated_at: "2026-10-05T10:00:00.000Z",
      },
    ];

    const mockRepo = createMockBenefitRepository({
      getTransactionsForAccount: vi.fn().mockResolvedValue(txs),
    });

    const service = new BenefitsService(mockRepo);
    await service.evaluateAccountBenefits(
      {
        id: mockGoldAccount.id,
        name: mockGoldAccount.name,
        officialName: mockGoldAccount.official_name,
        type: mockGoldAccount.type,
        subtype: mockGoldAccount.subtype,
        createdAt: mockGoldAccount.created_at,
      },
      new Date("2026-10-15T12:00:00.000Z")
    );

    // Amex Gold dining credit limit is 10
    expect(mockRepo.upsertAccountBenefitState).toHaveBeenCalledWith(
      expect.objectContaining({
        benefit_id: "amex_gold_dining",
        spent_amount: 10,
        status: "completed",
        last_transaction_date_applied: "2026-10-02",
      })
    );
  });

  it("uses historical period snapshots directly when available, bypassing raw transaction iteration", async () => {
    const mockCsrAccount: Account = {
      id: "acc_csr",
      plaid_account_id: "acc_csr",
      user_id: "user_csr",
      item_id: "link_1",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "4321",
      type: "credit",
      subtype: "credit card",
      current_balance: 1000,
      available_balance: 9000,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2025-01-01T00:00:00.000Z",
      updated_at: "2025-01-01T00:00:00.000Z",
    };

    const mockSnapshots = [
      {
        id: "snap_1",
        account_id: "acc_csr",
        benefit_id: "csr_lyft",
        period_label: "Sep 2026",
        period_start: "2026-09-01T00:00:00.000Z",
        period_end: "2026-09-30T23:59:59.999Z",
        spent_amount: 10,
        status: "completed" as const,
        last_transaction_date_applied: "2026-09-15",
        matching_transaction_ids: ["tx_old_1"],
        created_at: "2026-10-01T00:00:00.000Z",
        updated_at: "2026-10-01T00:00:00.000Z",
      },
    ];

    // Raw transaction in Sep 2026 that would match Lyft criteria if evaluated
    const mockRawSepTx: Transaction = {
      id: "tx_raw_sep",
      account_id: "acc_csr",
      amount: 50,
      date: "2026-09-10",
      authorized_date: null,
      name: "Lyft Ride (Raw)",
      merchant_name: "Lyft",
      category: "Travel",
      category_detailed: "Taxi & Rideshare",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-09-10T10:00:00.000Z",
      updated_at: "2026-09-10T10:00:00.000Z",
    };

    const criteriaSpy = vi.spyOn(evaluator, "transactionMatchesCriteria");

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockCsrAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue([]),
      getBenefitPeriodSnapshotsByUser: vi.fn().mockResolvedValue(mockSnapshots),
      getTransactionsForAccount: vi.fn().mockResolvedValue([mockRawSepTx]),
    });

    const service = new BenefitsService(mockRepo);
    const dashboard = await service.getEvaluatedBenefitsDashboard("user_csr", new Date("2026-10-15T12:00:00.000Z"));

    const card = dashboard.cards[0];
    const sepLyft = card.previousBenefits.find((b) => b.rule.id === "csr_lyft" && b.periodLabel === "Sep 2026");
    expect(sepLyft).toBeDefined();
    expect(sepLyft!.status).toBe("completed");
    expect(sepLyft!.spentAmountRounded).toBe(10);
    expect(sepLyft!.matchingTransactionIds).toEqual(["tx_old_1"]);

    // Validates that since snapshot exists for csr_lyft in Sep 2026, no criteria matching was called for csr_lyft
    const lyftRule = card.cardConfig.benefits.find((b) => b.id === "csr_lyft")!;
    expect(criteriaSpy).not.toHaveBeenCalledWith(
      expect.anything(),
      lyftRule.criteria
    );
    expect(sepLyft!.matchingTransactionIds).not.toContain("tx_raw_sep");
  });

  it("saves new historical period snapshots to database on first evaluation", async () => {
    const mockCsrAccount: Account = {
      id: "acc_csr",
      plaid_account_id: "acc_csr",
      user_id: "user_csr",
      item_id: "link_1",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "4321",
      type: "credit",
      subtype: "credit card",
      current_balance: 1000,
      available_balance: 9000,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-08-01T00:00:00.000Z",
      updated_at: "2026-08-01T00:00:00.000Z",
    };

    const mockTxs: Transaction[] = [
      {
        id: "tx_lyft_sep",
        account_id: "acc_csr",
        amount: 12,
        date: "2026-09-10",
        authorized_date: null,
        name: "Lyft Ride",
        merchant_name: "Lyft",
        category: "Travel",
        category_detailed: "Taxi & Rideshare",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-10T10:00:00.000Z",
        updated_at: "2026-09-10T10:00:00.000Z",
      },
    ];

    const mockSaveSnapshots = vi.fn().mockResolvedValue(undefined);
    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockCsrAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue([]),
      getBenefitPeriodSnapshotsByUser: vi.fn().mockResolvedValue([]),
      getTransactionsForAccount: vi.fn().mockResolvedValue(mockTxs),
      saveBenefitPeriodSnapshots: mockSaveSnapshots,
    });

    const service = new BenefitsService(mockRepo);
    await service.getEvaluatedBenefitsDashboard("user_csr", new Date("2026-10-15T12:00:00.000Z"));

    expect(mockSaveSnapshots).toHaveBeenCalled();
    const savedCalls = mockSaveSnapshots.mock.calls[0][0];
    const sepLyftSnapshot = savedCalls.find((s: any) => s.benefit_id === "csr_lyft" && s.period_label === "Sep 2026");
    expect(sepLyftSnapshot).toBeDefined();
    expect(sepLyftSnapshot.status).toBe("completed");
    expect(sepLyftSnapshot.matching_transaction_ids).toContain("tx_lyft_sep");
  });

  it("ensureMissingUserBenefitStates skips transaction checks and state upserts when all benefit rows already exist", async () => {
    const mockAccount: Account = {
      id: "acc_gold",
      plaid_account_id: "acc_gold",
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

    const existingStates: AccountBenefitStateRecord[] = [
      "amex_gold_dining",
      "amex_gold_uber",
      "amex_gold_resy",
      "amex_gold_dunkin",
    ].map((benefitId, idx) => ({
      id: `state_${idx}`,
      account_id: "acc_gold",
      benefit_id: benefitId,
      period_start: "2026-10-01T00:00:00.000Z",
      period_end: "2026-10-31T23:59:59.999Z",
      spent_amount: 5,
      status: "active" as const,
      last_transaction_date_applied: "2026-10-01",
      updated_at: "2026-10-02T10:00:00.000Z",
    }));

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue(existingStates),
    });

    const service = new BenefitsService(mockRepo);
    const result = await service.ensureMissingUserBenefitStates("user_1", referenceNow);

    expect(result).toEqual({
      checked: true,
      populated: false,
      populatedAccountIds: [],
    });
    expect(mockRepo.getLatestTransactionForAccount).not.toHaveBeenCalled();
    expect(mockRepo.getEarliestTransactionForAccount).not.toHaveBeenCalled();
    expect(mockRepo.getTransactionsForAccount).not.toHaveBeenCalled();
    expect(mockRepo.upsertAccountBenefitState).not.toHaveBeenCalled();
  });

  it("ensureMissingUserBenefitStates checks transactions and upserts only benefits without an existing row", async () => {
    const mockAccount: Account = {
      id: "acc_gold",
      plaid_account_id: "acc_gold",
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

    // amex_gold_dining, amex_gold_uber, amex_gold_resy already exist; amex_gold_dunkin is missing
    const existingStates: AccountBenefitStateRecord[] = [
      "amex_gold_dining",
      "amex_gold_uber",
      "amex_gold_resy",
    ].map((benefitId, idx) => ({
      id: `state_${idx}`,
      account_id: "acc_gold",
      benefit_id: benefitId,
      period_start: "2026-10-01T00:00:00.000Z",
      period_end: "2026-10-31T23:59:59.999Z",
      spent_amount: 5,
      status: "active" as const,
      last_transaction_date_applied: "2026-10-01",
      updated_at: "2026-10-02T10:00:00.000Z",
    }));

    const dunkinTx: Transaction = {
      id: "tx_dunkin",
      account_id: "acc_gold",
      amount: -7,
      date: "2026-10-02",
      authorized_date: null,
      name: "Dunkin' Donuts",
      merchant_name: "Dunkin'",
      category: "FOOD_AND_DRINK",
      category_detailed: "FOOD_AND_DRINK_COFFEE",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-02T10:00:00.000Z",
      updated_at: "2026-10-02T10:00:00.000Z",
    };

    const upsertedBenefitIds: string[] = [];
    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockAccount]),
      getAccountBenefitStatesByUser: vi.fn().mockResolvedValue(existingStates),
      getTransactionsForAccount: vi.fn().mockResolvedValue([dunkinTx]),
      upsertAccountBenefitState: vi.fn().mockImplementation(async (input: UpsertAccountBenefitStateInput) => {
        upsertedBenefitIds.push(input.benefit_id);
        return {
          id: `state_${input.benefit_id}`,
          account_id: input.account_id,
          benefit_id: input.benefit_id,
          period_start: String(input.period_start),
          period_end: String(input.period_end),
          spent_amount: input.spent_amount,
          status: input.status ?? "active",
          last_transaction_date_applied: input.last_transaction_date_applied ?? null,
          updated_at: new Date().toISOString(),
        };
      }),
    });

    const service = new BenefitsService(mockRepo);
    const result = await service.ensureMissingUserBenefitStates("user_1", referenceNow);

    expect(result).toEqual({
      checked: true,
      populated: true,
      populatedAccountIds: ["acc_gold"],
    });
    expect(mockRepo.getTransactionsForAccount).toHaveBeenCalledTimes(1);
    expect(upsertedBenefitIds).toEqual(["amex_gold_dunkin"]);
    expect(mockRepo.upsertAccountBenefitState).toHaveBeenCalledWith(
      expect.objectContaining({
        account_id: "acc_gold",
        benefit_id: "amex_gold_dunkin",
        spent_amount: 7,
        status: "completed",
      })
    );
  });

  it("matches CSR dining credit on FOOD_AND_DRINK and evaluates it as a rebate", async () => {
    let savedDiningState: UpsertAccountBenefitStateInput | null = null;
    const novNow = new Date("2026-11-26T12:00:00.000Z");

    const mockCsrAccount: Account = {
      id: "D7jnV8nJnMHDzkDJaVbEIRqV7wJXJzCqKNpNY",
      plaid_account_id: "D7jnV8nJnMHDzkDJaVbEIRqV7wJXJzCqKNpNY",
      user_id: "user_csr",
      item_id: "link_csr",
      name: "Chase Sapphire Reserve",
      official_name: "Chase Sapphire Reserve",
      mask: "9999",
      type: "credit",
      subtype: "credit card",
      current_balance: 500,
      available_balance: 9500,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const diningCreditTx: Transaction = {
      id: "RkV6L86Y6BuARPA7Og5QuMwQgbb9vqCeYeo9o",
      account_id: "D7jnV8nJnMHDzkDJaVbEIRqV7wJXJzCqKNpNY",
      amount: -150,
      date: "2026-11-23",
      authorized_date: "2026-11-22",
      name: "DINING CREDIT $300/YEAR",
      merchant_name: null,
      category: "FOOD_AND_DRINK",
      category_detailed: "FOOD_AND_DRINK_RESTAURANT",
      pending: false,
      payment_channel: "other",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-11-25T00:40:11.544Z",
      updated_at: "2026-11-25T00:40:11.544Z",
    };

    const regularDiningTx: Transaction = {
      id: "tx_regular_dining",
      account_id: "D7jnV8nJnMHDzkDJaVbEIRqV7wJXJzCqKNpNY",
      amount: 250,
      date: "2026-11-20",
      authorized_date: "2026-11-19",
      name: "THE FRENCH LAUNDRY",
      merchant_name: "The French Laundry",
      category: "FOOD_AND_DRINK",
      category_detailed: "FOOD_AND_DRINK_RESTAURANT",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-11-21T00:40:11.544Z",
      updated_at: "2026-11-21T00:40:11.544Z",
    };

    const mockRepo = createMockBenefitRepository({
      getAccounts: vi.fn().mockResolvedValue([mockCsrAccount]),
      getTransactionsForAccount: vi.fn().mockResolvedValue([diningCreditTx, regularDiningTx]),
      upsertAccountBenefitState: vi.fn().mockImplementation(async (input) => {
        if (input.benefit_id === "csr_dining_credit") {
          savedDiningState = input;
        }
        return {
          id: `state_${input.benefit_id}`,
          ...input,
          updated_at: new Date().toISOString(),
        } as any;
      }),
    });

    const service = new BenefitsService(mockRepo);
    await service.evaluateAccountBenefits(
      {
        id: mockCsrAccount.id,
        name: mockCsrAccount.name,
        officialName: mockCsrAccount.official_name,
        createdAt: mockCsrAccount.created_at,
      },
      novNow
    );

    expect(savedDiningState).toBeDefined();
    expect((savedDiningState as unknown as UpsertAccountBenefitStateInput).spent_amount).toBe(150);
    expect((savedDiningState as unknown as UpsertAccountBenefitStateInput).status).toBe("completed");
    expect((savedDiningState as unknown as UpsertAccountBenefitStateInput).last_transaction_date_applied).toBe("2026-11-23");
  });
});
