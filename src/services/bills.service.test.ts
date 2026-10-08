import test from "node:test";
import assert from "node:assert/strict";
import {
  BillsService,
  deriveAccountDueDay,
  deriveMinimumPayment,
} from "./bills.service";
import {
  DatabaseAdapter,
  Account,
  Bill,
  BillNotificationSettings,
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
    upsertAccountBenefitState: async (s) => s as any,
    deleteAccountBenefitStates: async () => {},
    getTransactionsForAccount: async () => [],
    getLatestTransactionForAccount: async () => null,
    getEarliestTransactionForAccount: async () => null,
    getBills: async () => [],
    getBill: async () => null,
    upsertBill: async (b) =>
      ({
        id: b.id || "generated_bill_id",
        userId: b.userId,
        accountId: b.accountId || null,
        name: b.name,
        statementAmount: b.statementAmount,
        minimumAmountDue: b.minimumAmountDue || null,
        dueDate: b.dueDate,
        isPaid: Boolean(b.isPaid),
        paidDate: b.paidDate || null,
        autoPayEnabled: Boolean(b.autoPayEnabled),
        category: b.category || "Other",
        notes: b.notes || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Bill),
    markBillPaid: async (id, userId, isPaid, paidDate) =>
      ({
        id,
        userId,
        accountId: null,
        name: "Test Bill",
        statementAmount: 100,
        minimumAmountDue: 25,
        dueDate: "2026-10-15",
        isPaid,
        paidDate: isPaid ? (paidDate || "2026-10-15") : null,
        autoPayEnabled: false,
        category: "Credit Cards",
        notes: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Bill),
    deleteBill: async () => {},
    getBillNotificationSettings: async () => null,
    upsertBillNotificationSettings: async (s) =>
      ({
        id: "notif_1",
        userId: s.userId,
        enabled: s.enabled ?? true,
        leadDays: s.leadDays ?? 3,
        notifyOnDueDate: s.notifyOnDueDate ?? true,
        pushSubscription: s.pushSubscription ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as BillNotificationSettings),
    ...overrides,
  };
}

const mockCreditAccount: Account = {
  id: "acc_sapphire",
  user_id: "user_123",
  item_id: "item_1",
  name: "Chase Sapphire",
  official_name: "Chase Sapphire Reserve",
  mask: "4321",
  type: "credit",
  subtype: "credit card",
  current_balance: 1450.75,
  available_balance: 8549.25,
  limit_amount: 10000,
  iso_currency_code: "USD",
  color_gradient: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const mockLoanAccount: Account = {
  id: "acc_mortgage",
  user_id: "user_123",
  item_id: "item_2",
  name: "Home Mortgage",
  official_name: "Rocket Mortgage",
  mask: "9988",
  type: "loan",
  subtype: "mortgage",
  current_balance: 2450.0,
  available_balance: null,
  limit_amount: null,
  iso_currency_code: "USD",
  color_gradient: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const mockCheckingAccount: Account = {
  id: "acc_checking",
  user_id: "user_123",
  item_id: "item_3",
  name: "Checking",
  official_name: "Premier Checking",
  mask: "1122",
  type: "depository",
  subtype: "checking",
  current_balance: 5000,
  available_balance: 5000,
  limit_amount: null,
  iso_currency_code: "USD",
  color_gradient: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

test("deriveAccountDueDay", () => {
  assert.equal(deriveAccountDueDay(mockLoanAccount), 1); // "mortgage" -> 1
  assert.equal(deriveAccountDueDay(mockCreditAccount), 18); // "sapphire" -> 18
  assert.equal(
    deriveAccountDueDay({ ...mockCreditAccount, official_name: "Amex Gold Card" }),
    22
  ); // "gold" -> 22
  assert.equal(
    deriveAccountDueDay({ ...mockCreditAccount, official_name: "Amex Platinum Card" }),
    26
  ); // "platinum" -> 26
  assert.equal(
    deriveAccountDueDay({ ...mockCreditAccount, official_name: "Tesla Financing" }),
    12
  ); // "tesla" -> 12
});

test("deriveMinimumPayment", () => {
  assert.equal(deriveMinimumPayment("loan", 2450), 2450); // Loans full balance
  assert.equal(deriveMinimumPayment("credit", 0), 0);
  assert.equal(deriveMinimumPayment("credit", 500), 25); // 2% of 500 is $10 -> clamped to $25 minimum
  assert.equal(deriveMinimumPayment("credit", 2000), 40); // 2% of 2000 is $40
});

test("BillsService - getBillsCalendar", async (t) => {
  await t.test("discovers liability accounts and builds calendar items", async () => {
    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount, mockLoanAccount, mockCheckingAccount],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    // Reference date: 2026-10-15
    const refDate = new Date("2026-10-15T12:00:00Z");
    const result = await service.getBillsCalendar("user_123", "2026-10", refDate);

    assert.equal(result.month, "2026-10");
    // Should include credit and loan accounts, excluding checking
    assert.equal(result.bills.length, 2);

    const mortgageBill = result.bills.find((b) => b.accountId === "acc_mortgage");
    assert.ok(mortgageBill);
    assert.equal(mortgageBill.dueDate, "2026-10-01");
    assert.equal(mortgageBill.statementAmount, 2450.0);
    assert.equal(mortgageBill.status, "overdue"); // 2026-10-01 is before 2026-10-15

    const sapphireBill = result.bills.find((b) => b.accountId === "acc_sapphire");
    assert.ok(sapphireBill);
    assert.equal(sapphireBill.dueDate, "2026-10-18");
    assert.equal(sapphireBill.statementAmount, 1450.75);
    assert.equal(sapphireBill.status, "due_soon"); // 3 days remaining (18 - 15 = 3)

    // Summary calculations
    assert.equal(result.summary.totalStatementDue, 3900.75);
    assert.equal(result.summary.overdueCount, 1);
    assert.equal(result.summary.dueSoonCount, 1);
    assert.equal(result.summary.paidCount, 0);
    assert.equal(result.summary.nextBillDue?.id, mortgageBill.id); // Earliest unpaid bill
    assert.equal(result.notificationSettings.enabled, true);
    assert.equal(result.notificationSettings.leadDays, 3);
  });

  await t.test("merges stored custom bills and avoids duplicate account bills", async () => {
    const storedSapphireBill: Bill = {
      id: "stored_bill_1",
      userId: "user_123",
      accountId: "acc_sapphire",
      name: "Chase Sapphire (Custom)",
      statementAmount: 1200.0,
      minimumAmountDue: 35.0,
      dueDate: "2026-10-18",
      isPaid: true,
      paidDate: "2026-10-14",
      autoPayEnabled: true,
      category: "Credit Cards",
      notes: "Paid in full from checking",
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-14T00:00:00Z",
    };

    const storedElectricBill: Bill = {
      id: "stored_bill_2",
      userId: "user_123",
      accountId: null,
      name: "Electric Utility (PGE)",
      statementAmount: 180.5,
      minimumAmountDue: 180.5,
      dueDate: "2026-10-25",
      isPaid: false,
      paidDate: null,
      autoPayEnabled: false,
      category: "Utilities",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount],
      getBills: async () => [storedSapphireBill, storedElectricBill],
    });

    const service = new BillsService(mockDb);
    const refDate = new Date("2026-10-15T12:00:00Z");
    const result = await service.getBillsCalendar("user_123", "2026-10", refDate);

    // Stored bill for sapphire should replace derived one; electric bill should be included
    assert.equal(result.bills.length, 2);
    const sapphire = result.bills.find((b) => b.accountId === "acc_sapphire");
    assert.ok(sapphire);
    assert.equal(sapphire.id, "stored_bill_1");
    assert.equal(sapphire.isPaid, true);
    assert.equal(sapphire.status, "paid");

    const electric = result.bills.find((b) => b.name === "Electric Utility (PGE)");
    assert.ok(electric);
    assert.equal(electric.status, "upcoming"); // 2026-10-25 is 10 days away

    assert.equal(result.summary.paidCount, 1);
    assert.equal(result.summary.upcomingCount, 1);
    assert.equal(result.summary.totalPaidThisMonth, 1200.0);
  });
});

test("BillsService - markBillPaid", async (t) => {
  await t.test("marks a derived bill as paid by persisting to database", async () => {
    let upsertedInput: any = null;
    const mockDb = createMockDb({
      getAccount: async () => mockCreditAccount,
      upsertBill: async (input) => {
        upsertedInput = input;
        return {
          ...input,
          id: "new_persisted_id",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as any;
      },
    });

    const service = new BillsService(mockDb);
    const result = await service.markBillPaid(
      "user_123",
      "derived_acc_sapphire_2026-10-18",
      true,
      "2026-10-15"
    );

    assert.ok(upsertedInput);
    assert.equal(upsertedInput.accountId, "acc_sapphire");
    assert.equal(upsertedInput.dueDate, "2026-10-18");
    assert.equal(upsertedInput.isPaid, true);
    assert.equal(upsertedInput.paidDate, "2026-10-15");
    assert.equal(upsertedInput.statementAmount, 1450.75);
    assert.equal(result.id, "new_persisted_id");
  });

  await t.test("marks an existing database bill as paid", async () => {
    let markCalled = false;
    const mockDb = createMockDb({
      markBillPaid: async (id, userId, isPaid, paidDate) => {
        markCalled = true;
        return {
          id,
          userId,
          accountId: null,
          name: "Water Bill",
          statementAmount: 50,
          minimumAmountDue: 50,
          dueDate: "2026-10-20",
          isPaid,
          paidDate,
          autoPayEnabled: false,
          category: "Utilities",
          notes: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
      },
    });

    const service = new BillsService(mockDb);
    const result = await service.markBillPaid("user_123", "existing_bill_99", true, "2026-10-16");
    assert.equal(markCalled, true);
    assert.equal(result.id, "existing_bill_99");
    assert.equal(result.isPaid, true);
    assert.equal(result.paidDate, "2026-10-16");
  });
});

test("BillsService - notification settings & test payload", async (t) => {
  await t.test("updates and returns notification settings", async () => {
    let savedSettings: any = null;
    const mockDb = createMockDb({
      upsertBillNotificationSettings: async (input) => {
        savedSettings = input;
        return {
          ...input,
          id: "notif_user_123",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as any;
      },
    });

    const service = new BillsService(mockDb);
    const updated = await service.updateNotificationSettings("user_123", {
      enabled: false,
      leadDays: 5,
    });

    assert.equal(savedSettings.leadDays, 5);
    assert.equal(savedSettings.enabled, false);
    assert.equal(updated.leadDays, 5);
  });

  await t.test("generates test notification payload with nearest bill", async () => {
    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    const payload = await service.getTestNotificationPayload("user_123");

    assert.ok(payload.title.includes("Chase Sapphire Reserve"));
    assert.ok(payload.body.includes("$1,450.75"));
    assert.equal(payload.url, "/bills");
  });
});
