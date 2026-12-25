import { describe, it, expect, vi, beforeEach } from "vitest";
import { PlaidService, PlaidApiAdapter, resolveIngestedTransactionName } from "./PlaidService";
import type { PlaidRepositoryPort } from "../ports/PlaidRepositoryPort";
import { PlaidLink } from "@/lib/db/types";
import { BenefitsService } from "@/domains/benefits/services/BenefitsService";
import { screenCache } from "@/lib/cache/screen-cache";

beforeEach(() => {
  screenCache.clear();
});

function createMockPlaidRepository(
  overrides: Partial<PlaidRepositoryPort> = {}
): PlaidRepositoryPort {
  return {
    getPlaidLinks: vi.fn().mockResolvedValue([]),
    getPlaidLink: vi.fn().mockResolvedValue(null),
    savePlaidLink: vi.fn().mockImplementation(async (l) => l as any),
    updatePlaidLinkCursor: vi.fn().mockResolvedValue(undefined),
    updatePlaidLinkStatus: vi.fn().mockResolvedValue(undefined),
    deletePlaidLink: vi.fn().mockResolvedValue(undefined),
    getAccounts: vi.fn().mockResolvedValue([]),
    saveAccounts: vi.fn().mockResolvedValue(undefined),
    upsertTransactions: vi.fn().mockResolvedValue(undefined),
    deleteTransactions: vi.fn().mockResolvedValue(undefined),
    getBills: vi.fn().mockResolvedValue([]),
    upsertBill: vi.fn().mockImplementation(async (b) => b as any),
    ...overrides,
  };
}

function createMockPlaidApi(
  overrides: Partial<PlaidApiAdapter> = {}
): Partial<PlaidApiAdapter> {
  return {
    fetchPlaidAccounts: vi.fn().mockResolvedValue({ accounts: [] }),
    fetchPlaidLiabilities: vi.fn().mockResolvedValue({ liabilities: null }),
    syncPlaidTransactions: vi.fn().mockResolvedValue({ added: [], modified: [], removed: [], nextCursor: null }),
    exchangePlaidPublicToken: vi.fn().mockResolvedValue({ access_token: "tok_access", item_id: "itm_123" }),
    createPlaidLinkToken: vi.fn().mockResolvedValue({ link_token: "link_sandbox_token", expiration: "2026-10-04T12:00:00Z" }),
    removePlaidItem: vi.fn().mockResolvedValue({ request_id: "req_remove_default" }),
    ...overrides,
  };
}

describe("PlaidService - getSyncStatus", () => {
  it("returns latest timestamp and success status when all links are good", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([
        {
          id: "acc_1",
          plaid_account_id: "acc_1",
          user_id: "user_1",
          item_id: "link_1",
          name: "Checking",
          official_name: "Checking",
          mask: "1234",
          type: "depository",
          subtype: "checking",
          current_balance: 100,
          available_balance: 100,
          limit_amount: null,
          iso_currency_code: "USD",
          color_gradient: null,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-03T15:00:00.000Z",
        },
      ]),
    });

    const service = new PlaidService(mockRepo);
    const result = await service.getSyncStatus("user_1");

    expect(result.lastRefreshedAt).toBe("2026-01-03T15:00:00.000Z");
    expect(result.lastSyncStatus).toBe("success");
  });

  it("returns status error if any link is in error or bad state", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "bad",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([]),
    });

    const service = new PlaidService(mockRepo);
    const result = await service.getSyncStatus("user_1");

    expect(result.lastSyncStatus).toBe("error");
  });
});

describe("PlaidService - syncUserData", () => {
  it("handles case with no connected links", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([]),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits);
    const result = await service.syncUserData("user_1");

    expect(result.success).toBe(true);
    expect(result.message).toMatch(/no connected accounts/i);
    expect(result.synced.added).toBe(0);
    expect(mockBenefits.checkAndReloadUserBenefits).toHaveBeenCalled();
  });

  it("syncs accounts and transactions for connected links", async () => {
    let savedAccounts: any[] = [];
    let upsertedTransactions: any[] = [];
    let updatedCursor: string | null = null;

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "access_token_real",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: "prev_cursor",
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      saveAccounts: vi.fn().mockImplementation(async (accs) => {
        savedAccounts = accs;
      }),
      upsertTransactions: vi.fn().mockImplementation(async (txs) => {
        upsertedTransactions = txs;
      }),
      updatePlaidLinkCursor: vi.fn().mockImplementation(async (_linkId, cursor) => {
        updatedCursor = cursor;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_plaid_1",
            name: "Sapphire Reserve",
            official_name: "Chase Sapphire Reserve",
            mask: "9999",
            type: "credit",
            subtype: "credit card",
            balances: {
              current: 1200,
              available: 8800,
              limit: 10000,
              iso_currency_code: "USD",
            },
          },
        ],
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [
          {
            transaction_id: "tx_plaid_1",
            account_id: "acc_plaid_1",
            amount: 25.0,
            date: "2026-10-02",
            name: "Lyft",
            merchant_name: "Lyft",
            personal_finance_category: { primary: "TRAVEL", detailed: "TRAVEL_TAXI" },
            pending: false,
          },
        ],
        modified: [],
        removed: [],
        nextCursor: "new_cursor_123",
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: true,
        reloadedAccountIds: ["acc_plaid_1"],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1");

    expect(result.success).toBe(true);
    expect(result.synced.added).toBe(1);
    expect(result.benefits.reloaded).toBe(true);
    expect(savedAccounts.length).toBe(1);
    expect(savedAccounts[0].id).toBe("acc_plaid_1");
    expect(upsertedTransactions.length).toBe(1);
    expect(upsertedTransactions[0].id).toBe("tx_plaid_1");
    expect(updatedCursor).toBe("new_cursor_123");
  });

  it("preserves custom account names and gradients when syncing balances", async () => {
    let savedAccounts: any[] = [];

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "access_token_real",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: "prev_cursor",
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([
        {
          id: "acc_plaid_1",
          plaid_account_id: "acc_plaid_1",
          user_id: "user_1",
          item_id: "link_1",
          name: "My Custom Checking",
          official_name: "My Custom Checking",
          mask: "9999",
          type: "depository",
          subtype: "checking",
          current_balance: 500,
          available_balance: 500,
          limit_amount: null,
          iso_currency_code: "USD",
          color_gradient: "from-blue-500 to-indigo-500",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      saveAccounts: vi.fn().mockImplementation(async (accs) => {
        savedAccounts = accs;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_plaid_1",
            name: "Plaid Checking Raw",
            official_name: "Chase Total Checking Raw",
            mask: "9999",
            type: "depository",
            subtype: "checking",
            balances: {
              current: 1500,
              available: 1500,
              limit: null,
              iso_currency_code: "USD",
            },
          },
        ],
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [],
        modified: [],
        removed: [],
        nextCursor: "new_cursor_123",
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1");

    expect(result.success).toBe(true);
    expect(savedAccounts.length).toBe(1);
    expect(savedAccounts[0].id).toBe("acc_plaid_1");
    expect(savedAccounts[0].name).toBe("My Custom Checking");
    expect(savedAccounts[0].official_name).toBe("My Custom Checking");
    expect(savedAccounts[0].color_gradient).toBe("from-blue-500 to-indigo-500");
    expect(savedAccounts[0].current_balance).toBe(1500);
  });

  it("pulls liabilities to update next_payment_due_date and syncs accurate bills", async () => {
    let savedAccounts: any[] = [];
    const upsertedBills: any[] = [];

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_cc_1",
          item_id: "itm_cc_1",
          access_token: "tok_cc_1",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([]),
      saveAccounts: vi.fn().mockImplementation(async (accs) => {
        savedAccounts = accs;
      }),
      getBills: vi.fn().mockResolvedValue([]),
      upsertBill: vi.fn().mockImplementation(async (b) => {
        upsertedBills.push(b);
        return b as any;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_sapphire_1",
            name: "Chase Sapphire",
            official_name: "Chase Sapphire Reserve",
            mask: "1234",
            type: "credit",
            subtype: "credit card",
            balances: {
              current: 2450.75,
              available: 7549.25,
              limit: 10000,
              iso_currency_code: "USD",
            },
          },
        ],
      }),
      fetchPlaidLiabilities: vi.fn().mockResolvedValue({
        liabilities: {
          credit: [
            {
              account_id: "acc_sapphire_1",
              next_payment_due_date: "2026-11-20",
              minimum_payment_amount: 45.0,
              last_statement_balance: 2400.0,
              last_statement_issue_date: "2026-10-25",
              is_overdue: false,
              last_payment_date: "2026-10-15",
              last_payment_amount: 500.0,
            },
          ],
        },
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [],
        modified: [],
        removed: [],
        nextCursor: null,
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1");

    expect(result.success).toBe(true);
    expect(savedAccounts.length).toBe(1);
    expect(savedAccounts[0].id).toBe("acc_sapphire_1");
    expect(savedAccounts[0].next_payment_due_date).toBe("2026-11-20");
    expect(savedAccounts[0].next_payment_amount).toBe(2400.0);
    expect(savedAccounts[0].minimum_payment_amount).toBe(45.0);
    expect(savedAccounts[0].last_payment_amount).toBe(500.0);
    expect(savedAccounts[0].last_payment_date).toBe("2026-10-15");

    expect(upsertedBills.length).toBe(1);
    expect(upsertedBills[0].accountId).toBe("acc_sapphire_1");
    expect(upsertedBills[0].dueDate).toBe("2026-11-20");
    expect(upsertedBills[0].statementAmount).toBe(2400.0);
    expect(upsertedBills[0].minimumAmountDue).toBe(45.0);
    expect(upsertedBills[0].category).toBe("Credit Cards");
  });

  it("preserves manual due date when syncing liabilities if isDueDateOverridden=true", async () => {
    const upsertedBills: any[] = [];

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_cc_1",
          item_id: "itm_cc_1",
          access_token: "tok_cc_1",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([]),
      getBills: vi.fn().mockResolvedValue([
        {
          id: "bill_override_1",
          userId: "user_1",
          accountId: "acc_sapphire_1",
          name: "Chase Sapphire",
          statementAmount: 2000.0,
          minimumAmountDue: 40.0,
          dueDate: "2026-11-20",
          dueDateOverride: "2026-11-28", // User manually set to Nov 28
          isPaid: false,
          paidDate: null,
          isPaidOverridden: false,
          isDueDateOverridden: true,
          autoPayEnabled: false,
          category: "Credit Cards",
          notes: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]),
      upsertBill: vi.fn().mockImplementation(async (b) => {
        upsertedBills.push(b);
        return b as any;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_sapphire_1",
            name: "Chase Sapphire",
            official_name: "Chase Sapphire Reserve",
            mask: "1234",
            type: "credit",
            subtype: "credit card",
            balances: {
              current: 2450.75,
              available: 7549.25,
              limit: 10000,
              iso_currency_code: "USD",
            },
          },
        ],
      }),
      fetchPlaidLiabilities: vi.fn().mockResolvedValue({
        liabilities: {
          credit: [
            {
              account_id: "acc_sapphire_1",
              next_payment_due_date: "2026-11-20",
              minimum_payment_amount: 45.0,
              last_statement_balance: 2400.0,
              last_statement_issue_date: "2026-10-25",
              is_overdue: false,
            },
          ],
        },
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [],
        modified: [],
        removed: [],
        nextCursor: null,
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1");

    expect(result.success).toBe(true);
    expect(upsertedBills.length).toBe(1);
    expect(upsertedBills[0].dueDate).toBe("2026-11-20");
    expect(upsertedBills[0].dueDateOverride).toBe("2026-11-28");
    expect(upsertedBills[0].statementAmount).toBe(2400.0);
  });

  it("gracefully falls back when fetchPlaidLiabilities fails", async () => {
    let savedAccounts: any[] = [];

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_dep_1",
          item_id: "itm_dep_1",
          access_token: "tok_dep_1",
          institution_id: "ins_bank",
          institution_name: "Local Credit Union",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([]),
      saveAccounts: vi.fn().mockImplementation(async (accs) => {
        savedAccounts = accs;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_checking_1",
            name: "Checking",
            official_name: "Total Checking",
            mask: "9876",
            type: "depository",
            subtype: "checking",
            balances: {
              current: 1000,
              available: 1000,
              limit: null,
              iso_currency_code: "USD",
            },
          },
        ],
      }),
      fetchPlaidLiabilities: vi.fn().mockRejectedValue(
        new Error("PRODUCT_NOT_READY: Liabilities product not available for item")
      ),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [],
        modified: [],
        removed: [],
        nextCursor: null,
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1");

    expect(result.success).toBe(true);
    expect(savedAccounts.length).toBe(1);
    expect(savedAccounts[0].id).toBe("acc_checking_1");
    expect(savedAccounts[0].next_payment_due_date).toBeNull();
  });
});

describe("PlaidService - exchangeAndLinkAccount", () => {
  it("exchanges token, removes duplicate institution, and saves accounts", async () => {
    let deletedLinkId: string | null = null;
    let savedLink: any = null;
    let savedAccounts: any[] = [];
    let upsertedTxs: any[] = [];

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_old",
          item_id: "itm_old",
          access_token: "tok_old",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ]),
      deletePlaidLink: vi.fn().mockImplementation(async (id) => {
        deletedLinkId = id;
      }),
      savePlaidLink: vi.fn().mockImplementation(async (l) => {
        savedLink = l as PlaidLink;
        return l as PlaidLink;
      }),
      saveAccounts: vi.fn().mockImplementation(async (accs) => {
        savedAccounts = accs;
      }),
      upsertTransactions: vi.fn().mockImplementation(async (txs) => {
        upsertedTxs = txs;
      }),
    });

    const mockApi = createMockPlaidApi({
      exchangePlaidPublicToken: vi.fn().mockResolvedValue({
        access_token: "access_token_new",
        item_id: "item_new_123",
      }),
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_new_1",
            name: "Checking",
            type: "depository",
            subtype: "checking",
            balances: { current: 500, available: 500, iso_currency_code: "USD" },
          },
        ],
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [],
        modified: [],
        removed: [],
        nextCursor: "cursor_start",
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.exchangeAndLinkAccount("user_1", {
      publicToken: "public-sandbox-token",
      institution: { institution_id: "ins_chase", name: "Chase" },
    });

    expect(result.success).toBe(true);
    expect(result.accountsCount).toBe(1);
    expect(mockApi.removePlaidItem).toHaveBeenCalledWith("tok_old");
    expect(deletedLinkId).toBe("link_old");
    expect(savedLink?.item_id).toBe("item_new_123");
    expect(savedAccounts[0].id).toBeDefined();
    expect(savedAccounts[0].plaid_account_id).toBe("acc_new_1");
    expect(upsertedTxs.length).toBe(0);
    expect(mockBenefits.checkAndReloadUserBenefits).toHaveBeenCalledWith("user_1");
  });

  it("preserves stable account identity, custom name, and bills when reconnecting an institution", async () => {
    let savedAccounts: any[] = [];
    const upsertedBills: any[] = [];

    const existingOldAccount = {
      id: "acc_existing_chase_checking",
      plaid_account_id: "acc_old_plaid_id",
      user_id: "user_1",
      item_id: "link_old",
      name: "My Custom Checking Name",
      official_name: "Chase Total Checking",
      mask: "1234",
      type: "depository",
      subtype: "checking",
      current_balance: 1500,
      available_balance: 1500,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-emerald-400 via-teal-500 to-cyan-600",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_old",
          item_id: "itm_old",
          access_token: "tok_old",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ]),
      getAccounts: vi.fn().mockResolvedValue([existingOldAccount]),
      saveAccounts: vi.fn().mockImplementation(async (accs) => {
        savedAccounts = accs;
      }),
      getBills: vi.fn().mockResolvedValue([
        {
          id: "bill_1",
          userId: "user_1",
          accountId: "acc_existing_chase_checking",
          name: "My Custom Checking Name",
          statementAmount: 0,
          dueDate: "2026-11-20",
          dueDateOverride: null,
          isPaid: false,
        },
      ]),
      upsertBill: vi.fn().mockImplementation(async (b) => {
        upsertedBills.push(b);
        return b as any;
      }),
    });

    // Inbound account from Plaid with brand new account_id ("acc_plaid_brand_new_id")
    // but same mask ("1234"), type ("depository"), and subtype ("checking")
    const mockApi = createMockPlaidApi({
      exchangePlaidPublicToken: vi.fn().mockResolvedValue({
        access_token: "access_token_relinked",
        item_id: "item_relinked_456",
      }),
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_plaid_brand_new_id",
            name: "Chase Total Checking (Refreshed)",
            official_name: "Chase Total Checking",
            mask: "1234",
            type: "depository",
            subtype: "checking",
            balances: { current: 2500, available: 2500, iso_currency_code: "USD" },
          },
        ],
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [
          {
            transaction_id: "tx_new_1",
            account_id: "acc_plaid_brand_new_id",
            amount: 50.0,
            date: "2026-11-18",
            name: "Grocery Store",
          },
        ],
        modified: [],
        removed: [],
        nextCursor: "cursor_new",
      }),
    });

    let upsertedTxs: any[] = [];
    mockRepo.upsertTransactions = vi.fn().mockImplementation(async (txs) => {
      upsertedTxs = txs;
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.exchangeAndLinkAccount("user_1", {
      publicToken: "public-sandbox-token-2",
      institution: { institution_id: "ins_chase", name: "Chase" },
    });

    expect(result.success).toBe(true);
    expect(savedAccounts.length).toBe(1);

    // CRITICAL: ID continuity preserved as the stable internal key
    expect(savedAccounts[0].id).toBe("acc_existing_chase_checking");
    expect(savedAccounts[0].plaid_account_id).toBe("acc_plaid_brand_new_id");

    // Custom user name preserved
    expect(savedAccounts[0].name).toBe("My Custom Checking Name");

    // Balances and link item updated
    expect(savedAccounts[0].current_balance).toBe(2500);
    expect(savedAccounts[0].item_id).toBe("item_item_relinked_456");

    // Ingested transactions mapped to the persistent account ID
    expect(upsertedTxs.length).toBe(1);
    expect(upsertedTxs[0].account_id).toBe("acc_existing_chase_checking");
    expect(mockBenefits.checkAndReloadUserBenefits).toHaveBeenCalledWith("user_1");
  });

  it("still completes relink if removePlaidItem fails on the old replaced item", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_old",
          item_id: "itm_old",
          access_token: "tok_old",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ]),
    });

    const mockApi = createMockPlaidApi({
      removePlaidItem: vi.fn().mockRejectedValue(new Error("Temporary Plaid error")),
    });
    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const result = await service.exchangeAndLinkAccount("user_1", {
      publicToken: "pub_tok",
      institution: { institution_id: "ins_chase", name: "Chase" },
    });

    expect(result.success).toBe(true);
    expect(mockApi.removePlaidItem).toHaveBeenCalledWith("tok_old");
    expect(mockRepo.deletePlaidLink).toHaveBeenCalledWith("link_old", "user_1");
  });
});

describe("PlaidService - Update Mode, Status Tracking & Disconnect", () => {
  it("createLinkToken passes accessToken when linkId is provided (Update Mode)", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLink: vi.fn().mockResolvedValue({
        id: "link_1",
        item_id: "itm_1",
        access_token: "access-sandbox-existing",
        institution_id: "ins_1",
        institution_name: "Chase",
        sync_cursor: null,
        status: "error",
        user_id: "user_1",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      }),
    });
    const mockApi = createMockPlaidApi();
    const service = new PlaidService(mockRepo, undefined, mockApi);

    const res = await service.createLinkToken("user_1", "link_1");

    expect(res.link_token).toBe("link_sandbox_token");
    expect(mockApi.createPlaidLinkToken).toHaveBeenCalledWith("user_1", {
      accessToken: "access-sandbox-existing",
    });
  });

  it("createLinkToken rejects missing or demo links in Update Mode", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLink: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: "link_demo",
        item_id: "itm_demo",
        access_token: "access-demo-token",
        institution_id: "ins_demo",
        institution_name: "Demo Bank",
        sync_cursor: null,
        status: "good",
        user_id: "user_1",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      }),
    });
    const service = new PlaidService(mockRepo, undefined, createMockPlaidApi());

    await expect(service.createLinkToken("user_1", "missing")).rejects.toThrow("Plaid link not found");
    await expect(service.createLinkToken("user_1", "link_demo")).rejects.toThrow(
      "Demo link cannot be updated via Plaid Link"
    );
  });

  it("completeLinkUpdate syncs the link and resets status to good", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLink: vi.fn().mockResolvedValue({
        id: "link_1",
        item_id: "itm_1",
        access_token: "access-sandbox-existing",
        institution_id: "ins_1",
        institution_name: "Chase",
        sync_cursor: "cur_1",
        status: "error",
        user_id: "user_1",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      }),
    });
    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_1",
            name: "Checking",
            mask: "1111",
            type: "depository",
            subtype: "checking",
            balances: { current: 400, available: 400, iso_currency_code: "USD" },
          },
        ],
      }),
      syncPlaidTransactions: vi.fn().mockResolvedValue({
        added: [],
        modified: [],
        removed: [],
        nextCursor: "cur_2",
      }),
    });
    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    const res = await service.completeLinkUpdate("user_1", "link_1");

    expect(res.success).toBe(true);
    expect(res.accountsCount).toBe(1);
    expect(mockRepo.updatePlaidLinkStatus).toHaveBeenCalledWith("link_1", "good");
    expect(mockRepo.updatePlaidLinkCursor).toHaveBeenCalledWith("link_1", "cur_2");
  });

  it("syncUserData marks link status as error on ITEM_LOGIN_REQUIRED", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ]),
    });
    const authError = {
      message: "ITEM_LOGIN_REQUIRED",
      body: { error_code: "ITEM_LOGIN_REQUIRED" },
    };
    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockRejectedValue(authError),
      syncPlaidTransactions: vi.fn().mockRejectedValue(authError),
    });
    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: true,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    await service.syncUserData("user_1");

    expect(mockRepo.updatePlaidLinkStatus).toHaveBeenCalledWith("link_1", "error");
  });

  it("disconnectLink calls removePlaidItem and deletes the DB link", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLink: vi.fn().mockResolvedValue({
        id: "link_1",
        item_id: "itm_1",
        access_token: "access-sandbox-tok",
        institution_id: "ins_1",
        institution_name: "Chase",
        sync_cursor: null,
        status: "good",
        user_id: "user_1",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      }),
    });
    const mockApi = createMockPlaidApi();
    const service = new PlaidService(mockRepo, undefined, mockApi);

    const res = await service.disconnectLink("user_1", "link_1");

    expect(res).toEqual({ success: true, linkId: "link_1", itemId: "itm_1" });
    expect(mockApi.removePlaidItem).toHaveBeenCalledWith("access-sandbox-tok");
    expect(mockRepo.deletePlaidLink).toHaveBeenCalledWith("link_1", "user_1");
  });

  it("disconnectLink tolerates ITEM_NOT_FOUND from Plaid and still deletes the DB link", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLink: vi.fn().mockResolvedValue({
        id: "link_1",
        item_id: "itm_1",
        access_token: "access-sandbox-gone",
        institution_id: "ins_1",
        institution_name: "Chase",
        sync_cursor: null,
        status: "error",
        user_id: "user_1",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      }),
    });
    const mockApi = createMockPlaidApi({
      removePlaidItem: vi.fn().mockRejectedValue({
        body: { error_code: "ITEM_NOT_FOUND" },
      }),
    });
    const service = new PlaidService(mockRepo, undefined, mockApi);

    const res = await service.disconnectLink("user_1", "link_1");

    expect(res.success).toBe(true);
    expect(mockRepo.deletePlaidLink).toHaveBeenCalledWith("link_1", "user_1");
  });

  it("getUserLinks omits access_token and flags demo links", async () => {
    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "secret_access_token",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "link_demo",
          item_id: "itm_demo",
          access_token: "access-demo-token",
          institution_id: "ins_demo",
          institution_name: "Demo Bank",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ]),
    });
    const service = new PlaidService(mockRepo, undefined, createMockPlaidApi());

    const links = await service.getUserLinks("user_1");

    expect(links).toHaveLength(2);
    expect((links[0] as any).access_token).toBeUndefined();
    expect(links[0].is_demo).toBe(false);
    expect(links[1].is_demo).toBe(true);
  });
});

describe("resolveIngestedTransactionName", () => {
  it("preserves primary name when it already contains DoorDash", () => {
    expect(resolveIngestedTransactionName({ name: "DoorDash*Walgreens" })).toBe("DoorDash*Walgreens");
    expect(resolveIngestedTransactionName({ name: "DOORDASH MCDONALDS" })).toBe("DOORDASH MCDONALDS");
  });

  it("restores DoorDash context from original_description when name lacks it", () => {
    const tx = {
      name: "Walgreens",
      merchant_name: "Walgreens",
      original_description: "DOORDASH*WALGREENS 1234",
    };
    expect(resolveIngestedTransactionName(tx)).toBe("DOORDASH*WALGREENS 1234");
  });

  it("restores DoorDash context from counterparties when name and original_description lack it", () => {
    const tx = {
      name: "Walgreens",
      merchant_name: "Walgreens",
      original_description: "WALGREENS 1234",
      counterparties: [
        { name: "DoorDash", type: "marketplace" },
        { name: "Walgreens", type: "merchant" },
      ],
    };
    expect(resolveIngestedTransactionName(tx)).toBe("DoorDash*Walgreens");
  });

  it("leaves standard merchant transactions unchanged when no DoorDash context exists", () => {
    const tx = {
      name: "Walgreens Store #1024",
      merchant_name: "Walgreens",
      original_description: "WALGREENS #1024 SAN FRANCISCO",
      counterparties: [{ name: "Walgreens", type: "merchant" }],
    };
    expect(resolveIngestedTransactionName(tx)).toBe("Walgreens Store #1024");
  });
});

describe("PlaidService liability bill zero-balance handling", () => {
  it("auto-marks <= $0 liability bills paid with isPaidOverridden=false and reverts if balance increases above $0", async () => {
    const upsertedBills: any[] = [];
    let storedBills: any[] = [];
    let statementBalance = 0;

    const mockRepo = createMockPlaidRepository({
      getPlaidLinks: vi.fn().mockResolvedValue([
        {
          id: "link_cc_zero",
          item_id: "itm_cc_zero",
          access_token: "tok_cc_zero",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ]),
      getBills: vi.fn().mockImplementation(async () => storedBills),
      upsertBill: vi.fn().mockImplementation(async (b) => {
        const saved = { ...b, id: b.id || "bill_zero_1" };
        upsertedBills.push(saved);
        storedBills = [saved];
        return saved;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockImplementation(async () => ({
        accounts: [
          {
            account_id: "acc_sapphire_zero",
            name: "Chase Sapphire",
            official_name: "Chase Sapphire Reserve",
            mask: "1234",
            type: "credit",
            subtype: "credit card",
            balances: {
              current: statementBalance,
              available: 10000 - statementBalance,
              limit: 10000,
              iso_currency_code: "USD",
            },
          },
        ],
      })),
      fetchPlaidLiabilities: vi.fn().mockImplementation(async () => ({
        liabilities: {
          credit: [
            {
              account_id: "acc_sapphire_zero",
              next_payment_due_date: "2026-11-20",
              minimum_payment_amount: statementBalance > 0 ? 25 : 0,
              last_statement_balance: statementBalance,
              last_statement_issue_date: "2026-10-25",
              is_overdue: false,
            },
          ],
        },
      })),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);

    // 1. Initial sync with $0 statement balance -> marked paid, isPaidOverridden=false
    await service.syncUserData("user_1");
    expect(upsertedBills[0].statementAmount).toBe(0);
    expect(upsertedBills[0].isPaid).toBe(true);
    expect(upsertedBills[0].paidDate).toBe("2026-11-20");
    expect(upsertedBills[0].isPaidOverridden).toBe(false);

    // 2. Subsequent sync with $250 statement balance -> reverts auto-zero paid back to unpaid
    statementBalance = 250;
    await service.syncUserData("user_1");
    expect(upsertedBills[1].statementAmount).toBe(250);
    expect(upsertedBills[1].isPaid).toBe(false);
    expect(upsertedBills[1].paidDate).toBeNull();
    expect(upsertedBills[1].isPaidOverridden).toBe(false);
  });

  it("sets isPaidOverridden=false and auto-marks <= $0 bills paid during exchangeAndLinkAccount", async () => {
    const upsertedBills: any[] = [];
    const mockRepo = createMockPlaidRepository({
      upsertBill: vi.fn().mockImplementation(async (b) => {
        upsertedBills.push(b);
        return b as any;
      }),
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: vi.fn().mockResolvedValue({
        accounts: [
          {
            account_id: "acc_zero_link",
            name: "Amex Gold",
            official_name: "American Express Gold",
            mask: "5555",
            type: "credit",
            subtype: "credit card",
            balances: { current: -10, available: 5000, limit: 5000, iso_currency_code: "USD" },
          },
        ],
      }),
      fetchPlaidLiabilities: vi.fn().mockResolvedValue({
        liabilities: {
          credit: [
            {
              account_id: "acc_zero_link",
              next_payment_due_date: "2026-11-22",
              minimum_payment_amount: 0,
              last_statement_balance: -10,
              is_overdue: false,
            },
          ],
        },
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: vi.fn().mockResolvedValue({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockRepo, mockBenefits, mockApi);
    await service.exchangeAndLinkAccount("user_1", {
      publicToken: "public_tok_123",
      institution: { institution_id: "ins_amex", name: "American Express" },
    });

    expect(upsertedBills.length).toBe(1);
    expect(upsertedBills[0].statementAmount).toBe(-10);
    expect(upsertedBills[0].isPaid).toBe(true);
    expect(upsertedBills[0].paidDate).toBe("2026-11-22");
    expect(upsertedBills[0].isPaidOverridden).toBe(false);
  });
});
