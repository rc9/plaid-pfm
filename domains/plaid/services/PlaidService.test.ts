import test from "node:test";
import assert from "node:assert/strict";
import { PlaidService, PlaidApiAdapter } from "./PlaidService";
import { DatabaseAdapter, PlaidLink } from "@/lib/db/types";
import { BenefitsService } from "@/domains/benefits/services/BenefitsService";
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

function createMockPlaidApi(overrides: Partial<PlaidApiAdapter> = {}): Partial<PlaidApiAdapter> {
  return {
    fetchPlaidAccounts: async () => ({ accounts: [] }),
    fetchPlaidLiabilities: async () => ({ liabilities: null }),
    syncPlaidTransactions: async () => ({ added: [], modified: [], removed: [], nextCursor: null }),
    exchangePlaidPublicToken: async () => ({ access_token: "tok_access", item_id: "itm_123" }),
    createPlaidLinkToken: async () => ({ link_token: "link_sandbox_token", expiration: "2026-10-04T12:00:00Z" }),
    verifyPlaidCredentials: async () => true,
    getPlaidConfig: () => ({ clientId: "test_client_id_long", secret: "test_secret", env: "sandbox" }),
    isServerPlaidConfigured: () => true,
    setPlaidRuntimeCredentials: () => {},
    persistPlaidEnv: () => {},
    ...overrides,
  };
}

test("PlaidService - getSyncStatus", async (t) => {
  await t.test("returns latest timestamp and success status when all links are good", async () => {
    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          client_id: "client_1",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      getAccounts: async () => [
        {
          id: "acc_1",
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
      ],
    });

    const service = new PlaidService(mockDb);
    const result = await service.getSyncStatus("user_1");

    assert.equal(result.lastRefreshedAt, "2026-01-03T15:00:00.000Z");
    assert.equal(result.lastSyncStatus, "success");
  });

  await t.test("returns status error if any link is in error or bad state", async () => {
    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "bad",
          client_id: "client_1",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      getAccounts: async () => [],
    });

    const service = new PlaidService(mockDb);
    const result = await service.getSyncStatus("user_1");

    assert.equal(result.lastSyncStatus, "error");
  });
});

test("PlaidService - syncUserData", async (t) => {
  await t.test("handles case with no connected links matching client id", async () => {
    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "tok_1",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          client_id: "other_client",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
    });

    let benefitsChecked = false;
    const mockBenefits = {
      checkAndReloadUserBenefits: async (_userId: string) => {
        benefitsChecked = true;
        return { checked: true, reloaded: false, reloadedAccountIds: [] };
      },
    } as unknown as BenefitsService;

    const service = new PlaidService(mockDb, mockBenefits);
    const result = await service.syncUserData("user_1", {
      clientId: "my_client",
      secret: "sec",
      env: "sandbox",
    });

    assert.equal(result.success, true);
    assert.match(result.message || "", /no connected accounts/i);
    assert.equal(result.synced.added, 0);
    assert.equal(benefitsChecked, true);
  });

  await t.test("syncs accounts and transactions for matching links", async () => {
    let savedAccounts: any[] = [];
    let upsertedTransactions: any[] = [];
    let updatedCursor: string | null = null;

    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "access_token_real",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: "prev_cursor",
          status: "good",
          client_id: "my_client",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      saveAccounts: async (accs) => {
        savedAccounts = accs;
      },
      upsertTransactions: async (txs) => {
        upsertedTransactions = txs;
      },
      updatePlaidLinkCursor: async (linkId, cursor) => {
        updatedCursor = cursor;
      },
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: async () => ({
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
      syncPlaidTransactions: async () => ({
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
      checkAndReloadUserBenefits: async () => ({
        checked: true,
        reloaded: true,
        reloadedAccountIds: ["acc_plaid_1"],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockDb, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1", {
      clientId: "my_client",
      secret: "sec",
      env: "sandbox",
    });

    assert.equal(result.success, true);
    assert.equal(result.synced.added, 1);
    assert.equal(result.benefits.reloaded, true);
    assert.equal(savedAccounts.length, 1);
    assert.equal(savedAccounts[0].id, "acc_plaid_1");
    assert.equal(upsertedTransactions.length, 1);
    assert.equal(upsertedTransactions[0].id, "tx_plaid_1");
    assert.equal(updatedCursor, "new_cursor_123");
  });

  await t.test("preserves custom account names and gradients when syncing balances", async () => {
    let savedAccounts: any[] = [];

    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_1",
          item_id: "itm_1",
          access_token: "access_token_real",
          institution_id: "ins_1",
          institution_name: "Chase",
          sync_cursor: "prev_cursor",
          status: "good",
          client_id: "my_client",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      getAccounts: async () => [
        {
          id: "acc_plaid_1",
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
      ],
      saveAccounts: async (accs) => {
        savedAccounts = accs;
      },
      upsertTransactions: async () => {},
      updatePlaidLinkCursor: async () => {},
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: async () => ({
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
      syncPlaidTransactions: async () => ({
        added: [],
        modified: [],
        removed: [],
        nextCursor: "new_cursor_123",
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: async () => ({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockDb, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1", {
      clientId: "my_client",
      secret: "sec",
      env: "sandbox",
    });

    assert.equal(result.success, true);
    assert.equal(savedAccounts.length, 1);
    assert.equal(savedAccounts[0].id, "acc_plaid_1");
    // Name, official_name, and color_gradient must be preserved from the existing account
    assert.equal(savedAccounts[0].name, "My Custom Checking");
    assert.equal(savedAccounts[0].official_name, "My Custom Checking");
    assert.equal(savedAccounts[0].color_gradient, "from-blue-500 to-indigo-500");
    // Balances should be updated to latest Plaid values
    assert.equal(savedAccounts[0].current_balance, 1500);
  });

  await t.test("pulls liabilities to update next_payment_due_date and syncs accurate bills", async () => {
    let savedAccounts: any[] = [];
    const upsertedBills: any[] = [];

    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_cc_1",
          item_id: "itm_cc_1",
          access_token: "tok_cc_1",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          client_id: "my_client",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      getAccounts: async () => [],
      saveAccounts: async (accs) => {
        savedAccounts = accs;
      },
      getBills: async () => [],
      upsertBill: async (b) => {
        upsertedBills.push(b);
        return b as any;
      },
      upsertTransactions: async () => {},
      updatePlaidLinkCursor: async () => {},
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: async () => ({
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
      fetchPlaidLiabilities: async () => ({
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
      syncPlaidTransactions: async () => ({
        added: [],
        modified: [],
        removed: [],
        nextCursor: null,
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: async () => ({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockDb, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1", {
      clientId: "my_client",
      secret: "sec",
      env: "sandbox",
    });

    assert.equal(result.success, true);
    assert.equal(savedAccounts.length, 1);
    assert.equal(savedAccounts[0].id, "acc_sapphire_1");
    // next_payment_due_date should be populated from Plaid liabilities
    assert.equal(savedAccounts[0].next_payment_due_date, "2026-11-20");

    // Bill should be automatically upserted with accurate Plaid due date & statement/minimum amounts
    assert.equal(upsertedBills.length, 1);
    assert.equal(upsertedBills[0].accountId, "acc_sapphire_1");
    assert.equal(upsertedBills[0].dueDate, "2026-11-20");
    assert.equal(upsertedBills[0].statementAmount, 2400.0);
    assert.equal(upsertedBills[0].minimumAmountDue, 45.0);
    assert.equal(upsertedBills[0].category, "Credit Cards");
  });

  await t.test("preserves manual due date when syncing liabilities if isDueDateOverridden=true", async () => {
    const upsertedBills: any[] = [];

    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_cc_1",
          item_id: "itm_cc_1",
          access_token: "tok_cc_1",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          client_id: "my_client",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      getAccounts: async () => [],
      saveAccounts: async () => {},
      getBills: async () => [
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
      ],
      upsertBill: async (b) => {
        upsertedBills.push(b);
        return b as any;
      },
      upsertTransactions: async () => {},
      updatePlaidLinkCursor: async () => {},
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: async () => ({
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
      fetchPlaidLiabilities: async () => ({
        liabilities: {
          credit: [
            {
              account_id: "acc_sapphire_1",
              next_payment_due_date: "2026-11-20", // Plaid reports Nov 20
              minimum_payment_amount: 45.0,
              last_statement_balance: 2400.0,
              last_statement_issue_date: "2026-10-25",
              is_overdue: false,
            },
          ],
        },
      }),
      syncPlaidTransactions: async () => ({
        added: [],
        modified: [],
        removed: [],
        nextCursor: null,
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: async () => ({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockDb, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1", {
      clientId: "my_client",
      secret: "sec",
      env: "sandbox",
    });

    assert.equal(result.success, true);
    assert.equal(upsertedBills.length, 1);
    // Plaid updates base dueDate to 2026-11-20 and preserves user's dueDateOverride 2026-11-28
    assert.equal(upsertedBills[0].dueDate, "2026-11-20");
    assert.equal(upsertedBills[0].dueDateOverride, "2026-11-28");
    assert.equal(upsertedBills[0].statementAmount, 2400.0);
  });

  await t.test("gracefully falls back when fetchPlaidLiabilities fails", async () => {
    let savedAccounts: any[] = [];

    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_dep_1",
          item_id: "itm_dep_1",
          access_token: "tok_dep_1",
          institution_id: "ins_bank",
          institution_name: "Local Credit Union",
          sync_cursor: null,
          status: "good",
          client_id: "my_client",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T10:00:00.000Z",
        },
      ],
      getAccounts: async () => [],
      saveAccounts: async (accs) => {
        savedAccounts = accs;
      },
      upsertTransactions: async () => {},
      updatePlaidLinkCursor: async () => {},
    });

    const mockApi = createMockPlaidApi({
      fetchPlaidAccounts: async () => ({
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
      fetchPlaidLiabilities: async () => {
        throw new Error("PRODUCT_NOT_READY: Liabilities product not available for item");
      },
      syncPlaidTransactions: async () => ({
        added: [],
        modified: [],
        removed: [],
        nextCursor: null,
      }),
    });

    const mockBenefits = {
      checkAndReloadUserBenefits: async () => ({
        checked: false,
        reloaded: false,
        reloadedAccountIds: [],
      }),
    } as unknown as BenefitsService;

    const service = new PlaidService(mockDb, mockBenefits, mockApi);
    const result = await service.syncUserData("user_1", {
      clientId: "my_client",
      secret: "sec",
      env: "sandbox",
    });

    // Sync succeeds even when liabilities fails
    assert.equal(result.success, true);
    assert.equal(savedAccounts.length, 1);
    assert.equal(savedAccounts[0].id, "acc_checking_1");
    assert.equal(savedAccounts[0].next_payment_due_date, null);
  });
});

test("PlaidService - exchangeAndLinkAccount", async (t) => {
  await t.test("exchanges token, removes duplicate institution, and saves accounts", async () => {
    let deletedLinkId: string | null = null;
    let savedLink: any = null;
    let savedAccounts: any[] = [];
    let upsertedTxs: any[] = [];

    const mockDb = createMockDb({
      getPlaidLinks: async () => [
        {
          id: "link_old",
          item_id: "itm_old",
          access_token: "tok_old",
          institution_id: "ins_chase",
          institution_name: "Chase",
          sync_cursor: null,
          status: "good",
          client_id: "client_1",
          user_id: "user_1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      deletePlaidLink: async (id) => {
        deletedLinkId = id;
      },
      savePlaidLink: async (l) => {
        savedLink = l as PlaidLink;
        return l as PlaidLink;
      },
      saveAccounts: async (accs) => {
        savedAccounts = accs;
      },
      upsertTransactions: async (txs) => {
        upsertedTxs = txs;
      },
      updatePlaidLinkCursor: async () => {},
    });

    const mockApi = createMockPlaidApi({
      exchangePlaidPublicToken: async () => ({
        access_token: "access_token_new",
        item_id: "item_new_123",
      }),
      fetchPlaidAccounts: async () => ({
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
      syncPlaidTransactions: async () => ({
        added: [],
        modified: [],
        removed: [],
        nextCursor: "cursor_start",
      }),
    });

    const service = new PlaidService(mockDb, undefined, mockApi);
    const result = await service.exchangeAndLinkAccount("user_1", {
      publicToken: "public-sandbox-token",
      institution: { institution_id: "ins_chase", name: "Chase" },
      credentials: { clientId: "client_1", secret: "sec_1", env: "sandbox" },
    });

    assert.equal(result.success, true);
    assert.equal(result.accountsCount, 1);
    assert.equal(deletedLinkId, "link_old");
    assert.equal(savedLink?.item_id, "item_new_123");
    assert.equal(savedAccounts[0].id, "acc_new_1");
    assert.equal(upsertedTxs.length, 0);
  });
});

test("PlaidService - getPlaidConfigSummary", () => {
  const mockApi = createMockPlaidApi({
    isServerPlaidConfigured: () => true,
    getPlaidConfig: () => ({
      clientId: "123456789abcdef",
      secret: "secret_123",
      env: "development",
    }),
  });

  const service = new PlaidService(createMockDb(), undefined, mockApi);
  const summary = service.getPlaidConfigSummary();

  assert.equal(summary.serverConfigured, true);
  assert.equal(summary.clientId, "123456789abcdef");
  assert.equal(summary.maskedClientId, "1234...cdef");
  assert.equal(summary.environment, "development");
  assert.equal(summary.hasSecret, true);
});

test("PlaidService - configureCredentials", async (t) => {
  await t.test("throws error if clientId or secret is missing", async () => {
    const service = new PlaidService();
    await assert.rejects(
      async () => service.configureCredentials({ clientId: "", secret: "sec" }),
      /Client ID is required/
    );
    await assert.rejects(
      async () => service.configureCredentials({ clientId: "id", secret: "" }),
      /Secret is required/
    );
  });

  await t.test("throws error if environment is invalid", async () => {
    const service = new PlaidService();
    await assert.rejects(
      async () =>
        service.configureCredentials({
          clientId: "id",
          secret: "sec",
          environment: "invalid_env",
        }),
      /Invalid environment/
    );
  });

  await t.test("verifies credentials and persists when requested", async () => {
    let verified = false;
    let savedRuntime = false;
    let savedEnv = false;

    const mockApi = createMockPlaidApi({
      verifyPlaidCredentials: async () => {
        verified = true;
        return true;
      },
      setPlaidRuntimeCredentials: () => {
        savedRuntime = true;
      },
      persistPlaidEnv: () => {
        savedEnv = true;
      },
    });

    const service = new PlaidService(createMockDb(), undefined, mockApi);
    const result = await service.configureCredentials({
      clientId: "client_val",
      secret: "sec_val",
      environment: "sandbox",
      persistToLocalEnv: true,
    });

    assert.equal(result.success, true);
    assert.equal(verified, true);
    assert.equal(savedRuntime, true);
    assert.equal(savedEnv, true);
  });
});
