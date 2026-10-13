import test from "node:test";
import assert from "node:assert/strict";
import { AccountsService } from "./AccountsService";
import { DatabaseAdapter, Account, PlaidLink } from "@/lib/db/types";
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
