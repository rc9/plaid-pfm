import { describe, it, test, expect, assert, vi, beforeEach } from "vitest";
import type { BillRepositoryPort } from "../ports/BillRepositoryPort";
import {
  BillsService,
  billsService,
  BillsCalendarData,
  deriveAccountDueDay,
  deriveMinimumPayment,
  resolveAccountBillDueDate,
  guessBillPayment,
  isPaymentTransaction,
  isMonthWithinHorizon,
  deriveLoanMonthlyAmount,
  deriveCreditCardBillAmount,
} from "@/domains";
import { isLoanBill } from "@/domains/bills/utils";
import {
  Account,
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  Transaction,
} from "@/lib/db/types";
import { ValidationError, NotFoundError } from "@/lib/errors";
import { screenCache } from "@/lib/cache/screen-cache";

beforeEach(() => {
  screenCache.clear();
});

function createMockBillRepository(overrides: Partial<BillRepositoryPort> = {}): BillRepositoryPort {
  return {
    getAccounts: vi.fn().mockResolvedValue([]),
    getAccount: vi.fn().mockResolvedValue(null),
    getBills: vi.fn().mockResolvedValue([]),
    getBill: vi.fn().mockResolvedValue(null),
    upsertBill: vi.fn().mockImplementation(async (b) =>
      ({
        id: b.id || "generated_bill_id",
        userId: b.userId,
        accountId: b.accountId || null,
        name: b.name,
        statementAmount: b.statementAmount,
        minimumAmountDue: b.minimumAmountDue ?? null,
        dueDate: b.dueDate,
        dueDateOverride: b.dueDateOverride ?? null,
        statementDate: b.statementDate ?? null,
        source: b.source ?? "transaction_derived",
        isFinalized: Boolean(b.isFinalized),
        isPaid: Boolean(b.isPaid),
        paidDate: b.paidDate || null,
        isPaidOverridden: b.isPaidOverridden ?? (b.isPaid !== undefined),
        isDueDateOverridden: Boolean(b.dueDateOverride),
        paidTransactionIds: b.paidTransactionIds || [],
        autoPayEnabled: Boolean(b.autoPayEnabled),
        category: b.category || "Other",
        notes: b.notes || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Bill)),
    markBillPaid: vi.fn().mockImplementation(async (id, userId, isPaid, paidDate, isPaidOverridden = true, paidTransactionIds = []) =>
      ({
        id,
        userId,
        accountId: null,
        name: "Test Bill",
        statementAmount: 100,
        minimumAmountDue: 25,
        dueDate: "2026-10-15",
        dueDateOverride: null,
        isPaid,
        paidDate: isPaid ? (paidDate || "2026-10-15") : null,
        isPaidOverridden,
        isDueDateOverridden: false,
        paidTransactionIds: isPaid ? (paidTransactionIds || []) : [],
        autoPayEnabled: false,
        category: "Credit Cards",
        notes: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Bill)),
    updateBillDueDate: vi.fn().mockImplementation(async (id, userId, dueDateOverride) =>
      ({
        id,
        userId,
        accountId: null,
        name: "Test Bill",
        statementAmount: 100,
        minimumAmountDue: 25,
        dueDate: "2026-10-18",
        dueDateOverride,
        isPaid: false,
        paidDate: null,
        isPaidOverridden: false,
        isDueDateOverridden: Boolean(dueDateOverride),
        paidTransactionIds: [],
        autoPayEnabled: false,
        category: "Credit Cards",
        notes: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as Bill)),
    deleteBill: vi.fn().mockResolvedValue(undefined),
    getBillNotificationSettings: vi.fn().mockResolvedValue(null),
    upsertBillNotificationSettings: vi.fn().mockImplementation(async (s) =>
      ({
        id: "notif_1",
        userId: s.userId,
        enabled: s.enabled ?? true,
        leadDays: s.leadDays ?? 3,
        notifyOnDueDate: s.notifyOnDueDate ?? true,
        pushSubscription: s.pushSubscription ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as BillNotificationSettings)),
    getTransactionsForAccount: vi.fn().mockResolvedValue([]),
    getTransactions: vi.fn().mockResolvedValue({ transactions: [], total: 0 }),
    ...overrides,
  };
}
const createMockDb = createMockBillRepository;

const mockCreditAccount: Account = {
  id: "acc_sapphire",
  plaid_account_id: "acc_sapphire",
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
  plaid_account_id: "acc_mortgage",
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
  plaid_account_id: "acc_checking",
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
  // Accurate due day from Plaid liabilities takes precedence
  assert.equal(
    deriveAccountDueDay({ ...mockCreditAccount, next_payment_due_date: "2026-11-23" }),
    23
  );
  assert.equal(
    deriveAccountDueDay({ ...mockLoanAccount, next_payment_due_date: "2026-11-05" }),
    5
  );
});

test("deriveMinimumPayment", () => {
  assert.equal(deriveMinimumPayment("loan", 2450), 2450); // Loans full balance
  assert.equal(deriveMinimumPayment("credit", 0), 0);
  assert.equal(deriveMinimumPayment("credit", 500), 25); // 2% of 500 is $10 -> clamped to $25 minimum
  assert.equal(deriveMinimumPayment("credit", 2000), 40); // 2% of 2000 is $40
});

describe("resolveAccountBillDueDate - 4-tier due date resolution", () => {
  it("Tier 1: uses next_payment_due_date from liability when it matches targetMonth", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: "2026-10-27",
    };
    const res = resolveAccountBillDueDate(account, "2026-10", []);
    assert.deepEqual(res, {
      dueDate: "2026-10-27",
      dueDateOverride: null,
      isDueDateOverridden: false,
      source: "liability",
    });
  });

  it("Tier 1: live liability takes precedence over previous manual override", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: "2026-10-27",
    };
    const prevBill: Bill = {
      id: "prev_1",
      userId: "user_123",
      accountId: account.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-09-18",
      dueDateOverride: "2026-09-22",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
    };
    const res = resolveAccountBillDueDate(account, "2026-10", [prevBill]);
    assert.equal(res.source, "liability");
    assert.equal(res.dueDate, "2026-10-27");
    assert.equal(res.dueDateOverride, null);
    assert.equal(res.isDueDateOverridden, false);
  });

  it("Tier 2: carries over previous manual override when no live liability for targetMonth", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: null,
    };
    const prevBill: Bill = {
      id: "prev_1",
      userId: "user_123",
      accountId: account.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-09-18",
      dueDateOverride: "2026-09-24",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
    };
    const res = resolveAccountBillDueDate(account, "2026-10", [prevBill]);
    assert.equal(res.source, "previous_override");
    assert.equal(res.dueDate, "2026-10-18"); // base fallback from deriveAccountDueDay
    assert.equal(res.dueDateOverride, "2026-10-24");
    assert.equal(res.isDueDateOverridden, true);
  });

  it("Tier 2: selects the most recent previous bill prior to targetMonth", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: null,
    };
    const olderBill: Bill = {
      id: "prev_older",
      userId: "user_123",
      accountId: account.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-07-18",
      dueDateOverride: "2026-07-12",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-07-01T00:00:00Z",
      updatedAt: "2026-07-01T00:00:00Z",
    };
    const recentBill: Bill = {
      id: "prev_recent",
      userId: "user_123",
      accountId: account.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-08-18",
      dueDateOverride: "2026-08-25",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-08-01T00:00:00Z",
      updatedAt: "2026-08-01T00:00:00Z",
    };
    const res = resolveAccountBillDueDate(account, "2026-10", [olderBill, recentBill]);
    assert.equal(res.source, "previous_override");
    assert.equal(res.dueDateOverride, "2026-10-25"); // uses the more recent August override
  });

  it("Tier 2: clamps override day to days in target month (e.g. 31st to 28th/30th)", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: null,
    };
    const prevBill31st: Bill = {
      id: "prev_31",
      userId: "user_123",
      accountId: account.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-01-18",
      dueDateOverride: "2026-01-31",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    };
    // February 2026 has 28 days
    const febRes = resolveAccountBillDueDate(account, "2026-02", [prevBill31st]);
    assert.equal(febRes.dueDateOverride, "2026-02-28");

    // April 2026 has 30 days
    const aprRes = resolveAccountBillDueDate(account, "2026-04", [prevBill31st]);
    assert.equal(aprRes.dueDateOverride, "2026-04-30");
  });

  it("Tier 2: ignores bills belonging to other accounts", () => {
    const account: Account = {
      ...mockCreditAccount,
      id: "my_account",
      next_payment_due_date: null,
    };
    const otherAccountBill: Bill = {
      id: "other_bill",
      userId: "user_123",
      accountId: "other_account",
      name: "Other Card",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-09-18",
      dueDateOverride: "2026-09-22",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
    };
    const res = resolveAccountBillDueDate(account, "2026-10", [otherAccountBill]);
    assert.notEqual(res.source, "previous_override");
    assert.equal(res.source, "heuristic");
  });

  it("Tier 2: falls through if immediately preceding bill has no override", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: null,
    };
    const prevBillNoOverride: Bill = {
      id: "prev_no_override",
      userId: "user_123",
      accountId: account.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-09-18",
      dueDateOverride: null,
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
    };
    const res = resolveAccountBillDueDate(account, "2026-10", [prevBillNoOverride]);
    assert.notEqual(res.source, "previous_override");
    assert.equal(res.source, "heuristic");
  });

  it("Tier 3: uses saved next_payment_due_date from earlier month when no override", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: "2026-08-23", // from a previous pull
    };
    const res = resolveAccountBillDueDate(account, "2026-10", []);
    assert.deepEqual(res, {
      dueDate: "2026-10-23",
      dueDateOverride: null,
      isDueDateOverridden: false,
      source: "saved_liability",
    });
  });

  it("Tier 3: clamps saved liability due date to target month days", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: "2026-01-31",
    };
    const res = resolveAccountBillDueDate(account, "2026-02", []);
    assert.equal(res.source, "saved_liability");
    assert.equal(res.dueDate, "2026-02-28");
  });

  it("Tier 4: falls back to deterministic heuristic when no liability and no overrides", () => {
    const account: Account = {
      ...mockCreditAccount,
      next_payment_due_date: null,
    };
    const res = resolveAccountBillDueDate(account, "2026-10", []);
    assert.deepEqual(res, {
      dueDate: "2026-10-18",
      dueDateOverride: null,
      isDueDateOverridden: false,
      source: "heuristic",
    });
  });
});

describe("BillsService - getBillsCalendar", () => {
  it("discovers liability accounts with live liability due dates and builds calendar items", async () => {
    const creditWithLiability: Account = {
      ...mockCreditAccount,
      next_payment_due_date: "2026-10-18",
    };
    const loanWithLiability: Account = {
      ...mockLoanAccount,
      next_payment_due_date: "2026-10-01",
    };
    const mockDb = createMockDb({
      getAccounts: async () => [creditWithLiability, loanWithLiability, mockCheckingAccount],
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
    // Loan bills are due on their due date (2026-10-01). On 2026-10-15, an unpaid mortgage is overdue!
    assert.equal(mortgageBill.status, "overdue");

    const sapphireBill = result.bills.find((b) => b.accountId === "acc_sapphire");
    assert.ok(sapphireBill);
    assert.equal(sapphireBill.dueDate, "2026-10-18");
    assert.equal(sapphireBill.statementAmount, 1450.75);
    // On 2026-10-15, with due date on 2026-10-18 (3 days away), it is due_soon.
    assert.equal(sapphireBill.status, "due_soon");

    // Summary calculations
    assert.equal(result.summary.totalStatementDue, 3900.75);
    assert.equal(result.summary.overdueCount, 1);
    assert.equal(result.summary.dueSoonCount, 1);
    assert.equal(result.summary.upcomingCount, 0);
    assert.equal(result.summary.paidCount, 0);
    assert.equal(result.summary.nextBillDue?.id, mortgageBill.id); // Earliest unpaid bill
    assert.equal(result.notificationSettings.enabled, true);
    assert.equal(result.notificationSettings.leadDays, 3);

    // Verify overdue status triggers after due date has passed (e.g. 2026-10-20 > 2026-10-18)
    screenCache.clear();
    const lateResult = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-20T12:00:00Z"));
    const lateSapphire = lateResult.bills.find((b) => b.accountId === "acc_sapphire");
    assert.equal(lateSapphire?.status, "overdue");
    assert.equal(lateResult.summary.overdueCount, 2); // Both mortgage and sapphire are now overdue
  });

  it("merges stored custom bills and avoids duplicate account bills", async () => {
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

  it("uses account next_payment_due_date from Plaid liabilities for target month", async () => {
    const accountWithLiabilityDueDate: Account = {
      ...mockCreditAccount,
      id: "acc_custom_due",
      name: "Sapphire Preferred", // fallback name hash would guess 18
      next_payment_due_date: "2026-10-27", // accurate Plaid liabilities due date
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithLiabilityDueDate],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    const refDate = new Date("2026-10-15T12:00:00Z");
    const result = await service.getBillsCalendar("user_123", "2026-10", refDate);

    assert.equal(result.bills.length, 1);
    const bill = result.bills[0];
    assert.equal(bill.dueDate, "2026-10-27"); // uses accurate 27th instead of fallback 18th
    assert.equal(bill.status, "upcoming");
  });

  it("Tier 2 integration: persists bill with manual override carried over from previous bill", async () => {
    let upsertedBill: any = null;
    const prevOverriddenBill: Bill = {
      id: "bill_sep",
      userId: "user_123",
      accountId: mockCreditAccount.id,
      name: "Chase Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-09-18",
      dueDateOverride: "2026-09-24",
      isPaid: true,
      paidDate: "2026-09-20",
      isPaidOverridden: true,
      isDueDateOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-20T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount],
      getBills: async () => [prevOverriddenBill],
      upsertBill: async (input) => {
        upsertedBill = input;
        return {
          ...input,
          id: "persisted_oct_bill",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
      },
    });

    const service = new BillsService(mockDb);
    const refDate = new Date("2026-10-15T12:00:00Z");
    const result = await service.getBillsCalendar("user_123", "2026-10", refDate);

    assert.equal(result.bills.length, 1);
    const octBill = result.bills[0];
    assert.equal(octBill.dueDate, "2026-10-24");
    assert.equal(octBill.dueDateOverride, undefined);
    assert.equal(octBill.isDueDateOverridden, true);
    assert.ok(upsertedBill, "upsertBill should have been called to persist override");
    assert.equal(upsertedBill.dueDateOverride, "2026-10-24");
    assert.equal(upsertedBill.isDueDateOverridden, true);
  });

  it("Tier 2 integration: carry-over chains across multiple subsequent months", async () => {
    const persistedBills: Bill[] = [
      {
        id: "bill_sep",
        userId: "user_123",
        accountId: mockCreditAccount.id,
        name: "Chase Sapphire",
        statementAmount: 500,
        minimumAmountDue: 25,
        dueDate: "2026-09-18",
        dueDateOverride: "2026-09-24",
        isPaid: false,
        paidDate: null,
        isPaidOverridden: false,
        isDueDateOverridden: true,
        paidTransactionIds: [],
        autoPayEnabled: false,
        category: "Credit Cards",
        notes: null,
        createdAt: "2026-09-01T00:00:00Z",
        updatedAt: "2026-09-01T00:00:00Z",
      },
    ];

    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount],
      getBills: async () => [...persistedBills],
      upsertBill: async (input) => {
        const bill = {
          ...input,
          id: `persisted_${persistedBills.length + 1}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
        persistedBills.push(bill);
        return bill;
      },
    });

    const service = new BillsService(mockDb);
    // 1. First round: October
    const octResult = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-01T12:00:00Z"));
    assert.equal(octResult.bills[0].dueDate, "2026-10-24");
    assert.equal(octResult.bills[0].dueDateOverride, undefined);

    // 2. Second round: November (should carry over from October)
    screenCache.clear();
    const novResult = await service.getBillsCalendar("user_123", "2026-11", new Date("2026-11-01T12:00:00Z"));
    assert.equal(novResult.bills[0].dueDate, "2026-11-24");
    assert.equal(novResult.bills[0].dueDateOverride, undefined);
    assert.equal(novResult.bills[0].isDueDateOverridden, true);
  });

  it("does not generate derived bills for accounts with only saved liability dates from past months (requires live liability or transaction)", async () => {
    const accountWithOldLiability: Account = {
      ...mockCreditAccount,
      next_payment_due_date: "2026-08-21", // saved from previous pull
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithOldLiability],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    const result = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-01T12:00:00Z"));

    // Account has no live liability for 2026-10, no override, and no payment transactions -> NOT plotted
    assert.equal(result.bills.length, 0);
    assert.equal(accountWithOldLiability.next_payment_due_date, "2026-08-21");
  });
});

describe("BillsService - markBillPaid", () => {
  it("marks a derived bill as paid by persisting to database", async () => {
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

  it("marks an existing database bill as paid", async () => {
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

  it("throws ValidationError when isPaid is not a boolean", async () => {
    const mockDb = createMockDb();
    const service = new BillsService(mockDb);

    await expect((service as any).markBillPaid("user_123", "bill_1", "not_boolean")).rejects.toThrow(
      "isPaid boolean is required"
    );
  });
});

describe("BillsService - updateBillDueDate", () => {
  it("manually sets due date for a derived bill, persisting it with dueDateOverride", async () => {
    let upsertedInput: any = null;
    const mockDb = createMockDb({
      getAccount: async () => mockCreditAccount,
      upsertBill: async (input) => {
        upsertedInput = input;
        return {
          ...input,
          id: "persisted_custom_due_bill",
          isDueDateOverridden: Boolean(input.dueDateOverride),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as any;
      },
    });

    const service = new BillsService(mockDb);
    const result = await service.updateBillDueDate(
      "user_123",
      "derived_acc_sapphire_2026-10-18",
      "2026-10-25"
    );

    assert.ok(upsertedInput);
    assert.equal(upsertedInput.accountId, "acc_sapphire");
    // Original dueDate must be preserved from derived ID
    assert.equal(upsertedInput.dueDate, "2026-10-18");
    // Override date is set
    assert.equal(upsertedInput.dueDateOverride, "2026-10-25");
    assert.equal(result.id, "persisted_custom_due_bill");
    assert.equal(result.dueDate, "2026-10-25");
    assert.equal(result.dueDateOverride, undefined);
    assert.equal(result.isDueDateOverridden, true);
  });

  it("manually sets due date for an existing database bill", async () => {
    let updatedDueArgs: any = null;
    const mockDb = createMockDb({
      getBill: async (id, userId) => ({
        id,
        userId,
        accountId: "acc_sapphire",
        name: "Chase Sapphire",
        statementAmount: 1450.75,
        minimumAmountDue: 29.02,
        dueDate: "2026-10-18",
        dueDateOverride: null,
        isPaid: false,
        paidDate: null,
        isPaidOverridden: false,
        isDueDateOverridden: false,
        autoPayEnabled: false,
        category: "Credit Cards",
        notes: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      updateBillDueDate: async (id, userId, dueDateOverride) => {
        updatedDueArgs = { id, userId, dueDateOverride };
        return {
          id,
          userId,
          accountId: "acc_sapphire",
          name: "Chase Sapphire",
          statementAmount: 1450.75,
          minimumAmountDue: 29.02,
          dueDate: "2026-10-18",
          dueDateOverride,
          isPaid: false,
          paidDate: null,
          isPaidOverridden: false,
          isDueDateOverridden: Boolean(dueDateOverride),
          autoPayEnabled: false,
          category: "Credit Cards",
          notes: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      },
    });

    const service = new BillsService(mockDb);
    const result = await service.updateBillDueDate("user_123", "bill_existing_1", "2026-10-28");

    assert.ok(updatedDueArgs);
    assert.equal(updatedDueArgs.id, "bill_existing_1");
    assert.equal(updatedDueArgs.dueDateOverride, "2026-10-28");
    assert.equal(result.dueDate, "2026-10-28");
    assert.equal(result.dueDateOverride, undefined);
    assert.equal(result.isDueDateOverridden, true);
  });

  it("clears manual due date override when passed null", async () => {
    let updatedDueArgs: any = null;
    const mockDb = createMockDb({
      getBill: async (id, userId) => ({
        id,
        userId,
        accountId: "acc_sapphire",
        name: "Chase Sapphire",
        statementAmount: 1450.75,
        minimumAmountDue: 29.02,
        dueDate: "2026-10-18",
        dueDateOverride: "2026-10-28",
        isPaid: false,
        paidDate: null,
        isPaidOverridden: false,
        isDueDateOverridden: true,
        autoPayEnabled: false,
        category: "Credit Cards",
        notes: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      updateBillDueDate: async (id, userId, dueDateOverride) => {
        updatedDueArgs = { id, userId, dueDateOverride };
        return {
          id,
          userId,
          accountId: "acc_sapphire",
          name: "Chase Sapphire",
          statementAmount: 1450.75,
          minimumAmountDue: 29.02,
          dueDate: "2026-10-18",
          dueDateOverride,
          isPaid: false,
          paidDate: null,
          isPaidOverridden: false,
          isDueDateOverridden: Boolean(dueDateOverride),
          autoPayEnabled: false,
          category: "Credit Cards",
          notes: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      },
    });

    const service = new BillsService(mockDb);
    const result = await service.updateBillDueDate("user_123", "bill_existing_1", null);

    assert.ok(updatedDueArgs);
    assert.equal(updatedDueArgs.id, "bill_existing_1");
    assert.equal(updatedDueArgs.dueDateOverride, null);
    assert.equal(result.dueDate, "2026-10-18");
    assert.equal(result.dueDateOverride, undefined);
    assert.equal(result.isDueDateOverridden, false);
  });

  it("throws ValidationError when dueDateOverride format is invalid", async () => {
    const mockDb = createMockDb();
    const service = new BillsService(mockDb);

    await expect(service.updateBillDueDate("user_123", "bill_1", "invalid-date")).rejects.toThrow(
      ValidationError
    );

    await expect(service.updateBillDueDate("user_123", "", "2026-10-25")).rejects.toThrow(
      "Bill ID is required"
    );
  });

  it("throws NotFoundError when existing bill is not found in database", async () => {
    const mockDb = createMockDb({
      getBill: async () => null,
    });
    const service = new BillsService(mockDb);

    await expect(service.updateBillDueDate("user_123", "bill_non_existent", "2026-10-25")).rejects.toThrow(
      NotFoundError
    );
  });

  it("in getBillsCalendar, manually adjusted due date takes precedence over default derived date and prevents duplicate", async () => {
    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount], // derived default would be 2026-10-18
      getBills: async () => [
        {
          id: "bill_override_1",
          userId: "user_123",
          accountId: "acc_sapphire",
          name: "Chase Sapphire Preferred",
          statementAmount: 1450.75,
          minimumAmountDue: 29.02,
          dueDate: "2026-10-18",
          dueDateOverride: "2026-10-25", // user moved due date to 25th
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
    });

    const service = new BillsService(mockDb);
    const refDate = new Date("2026-10-10T12:00:00Z");
    const calendar = await service.getBillsCalendar("user_123", "2026-10", refDate);

    // Should only have 1 bill for the account, with the manually overridden due date
    assert.equal(calendar.bills.length, 1);
    assert.equal(calendar.bills[0].id, "bill_override_1");
    assert.equal(calendar.bills[0].dueDate, "2026-10-25");
    assert.equal(calendar.bills[0].dueDateOverride, undefined);
    assert.equal(calendar.bills[0].isDueDateOverridden, true);
  });
});

describe("BillsService - notification settings & test payload", () => {
  it("updates and returns notification settings", async () => {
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

  it("generates test notification payload with nearest bill", async () => {
    const currentMonthStr = new Date().toISOString().slice(0, 7);
    const mockDb = createMockDb({
      getAccounts: async () => [
        {
          ...mockCreditAccount,
          next_payment_due_date: `${currentMonthStr}-18`,
        },
      ],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    const payload = await service.getTestNotificationPayload("user_123");

    assert.ok(payload.title.includes("Chase Sapphire Reserve"));
    assert.ok(payload.body.includes("$1,450.75"));
    assert.equal(payload.url, "/bills");
  });
});

describe("BillsService - Payment Guessing Heuristics (guessBillPayment)", () => {
  const creditAccount: Account = {
    id: "acc_cc_1",
    plaid_account_id: "acc_cc_1",
    user_id: "user_123",
    item_id: "item_1",
    name: "Chase Sapphire",
    official_name: "Chase Sapphire Preferred",
    mask: "1234",
    type: "credit",
    subtype: "credit card",
    current_balance: 500,
    available_balance: 4500,
    limit_amount: 5000,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  const sampleBill: Bill = {
    id: "bill_1",
    userId: "user_123",
    accountId: "acc_cc_1",
    name: "Chase Sapphire Preferred",
    statementAmount: 500,
    minimumAmountDue: 25,
    dueDate: "2026-11-18",
    isPaid: false,
    paidDate: null,
    isPaidOverridden: false,
    autoPayEnabled: false,
    category: "Credit Cards",
    notes: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  };

  it("matches Plaid sandbox AUTOMATIC PAYMENT - THANK description", () => {
    const tx: Transaction = {
      id: "tx_auto",
      account_id: "acc_cc_1",
      amount: 500,
      date: "2026-10-20",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-20T00:00:00Z",
      updated_at: "2026-10-20T00:00:00Z",
    };

    assert.equal(isPaymentTransaction(tx, creditAccount, sampleBill), true);
    const result = guessBillPayment(sampleBill, creditAccount, [tx]);
    assert.ok(result);
    assert.equal(result.isPaid, true);
    assert.equal(result.isGuessedPaid, true);
    assert.equal(result.paidDate, "2026-10-20");
  });

  it("matches negative credit amount into credit card", () => {
    const tx: Transaction = {
      id: "tx_credit",
      account_id: "acc_cc_1",
      amount: -500,
      date: "2026-10-25",
      authorized_date: null,
      name: "Online Payment to Credit Card",
      merchant_name: null,
      category: "TRANSFER_IN",
      category_detailed: "TRANSFER_IN_ACCOUNT_TRANSFER",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-25T00:00:00Z",
      updated_at: "2026-10-25T00:00:00Z",
    };

    const result = guessBillPayment(sampleBill, creditAccount, [tx]);
    assert.ok(result);
    assert.equal(result.isPaid, true);
    assert.equal(result.isGuessedPaid, true);
    assert.equal(result.paidDate, "2026-10-25");
  });

  it("rejects payment transaction dated before statement date (applies to preceding statement)", () => {
    // Statement date is 2026-10-18 (for dueDate 2026-11-18). A payment on 2026-10-10 preceded this statement and applied to September statement.
    const preTx: Transaction = {
      id: "tx_pre",
      account_id: "acc_cc_1",
      amount: 500,
      date: "2026-10-10",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-10T00:00:00Z",
      updated_at: "2026-10-10T00:00:00Z",
    };

    const result = guessBillPayment(sampleBill, creditAccount, [preTx]);
    assert.ok(result);
    assert.equal(result.isPaid, false);
    assert.equal(result.isGuessedPaid, false);
    assert.equal(result.paidDate, null);
  });

  it("rejects payment transaction already applied to another bill (single-use)", () => {
    const tx: Transaction = {
      id: "tx_claimed",
      account_id: "acc_cc_1",
      amount: 500,
      date: "2026-10-20",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-20T00:00:00Z",
      updated_at: "2026-10-20T00:00:00Z",
    };

    const usedIds = new Set<string>(["tx_claimed"]);
    const result = guessBillPayment(sampleBill, creditAccount, [tx], usedIds);
    assert.ok(result);
    assert.equal(result.isPaid, false);
    assert.equal(result.isGuessedPaid, false);
  });

  it("automatically marks bill paid when statementAmount is zero or less", () => {
    const zeroBill: Bill = {
      ...sampleBill,
      statementAmount: 0,
    };
    const resultZero = guessBillPayment(zeroBill, creditAccount, []);
    assert.ok(resultZero);
    assert.equal(resultZero.isPaid, true);
    assert.equal(resultZero.isGuessedPaid, true);

    const negativeBill: Bill = {
      ...sampleBill,
      statementAmount: -25.5,
    };
    const resultNeg = guessBillPayment(negativeBill, creditAccount, []);
    assert.ok(resultNeg);
    assert.equal(resultNeg.isPaid, true);
    assert.equal(resultNeg.isGuessedPaid, true);
  });

  it("rejects merchant refunds on credit card (e.g. Amazon refund)", () => {
    const tx: Transaction = {
      id: "tx_refund",
      account_id: "acc_cc_1",
      amount: -45.99,
      date: "2026-10-12",
      authorized_date: null,
      name: "Amazon.com Return Refund",
      merchant_name: "Amazon",
      category: "GENERAL_MERCHANDISE",
      category_detailed: "GENERAL_MERCHANDISE_ONLINE_MARKETPLACES",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-12T00:00:00Z",
      updated_at: "2026-10-12T00:00:00Z",
    };

    const result = guessBillPayment(sampleBill, creditAccount, [tx]);
    assert.ok(result);
    assert.equal(result.isPaid, false);
    assert.equal(result.isGuessedPaid, false);
    assert.equal(result.paidDate, null);
  });

  it("rejects transactions belonging to a different account", () => {
    const diffAccountTx: Transaction = {
      id: "tx_diff_acc",
      account_id: "acc_checking_99", // Different account than sampleBill.accountId ("acc_cc_1")
      amount: -500,
      date: "2026-10-10",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-10T00:00:00Z",
      updated_at: "2026-10-10T00:00:00Z",
    };

    assert.equal(isPaymentTransaction(diffAccountTx, creditAccount, sampleBill), false);
    const result = guessBillPayment(sampleBill, creditAccount, [diffAccountTx]);
    assert.ok(result);
    assert.equal(result.isPaid, false);
    assert.equal(result.isGuessedPaid, false);
    assert.equal(result.paidDate, null);
  });

  it("rejects transactions on depository/checking account (only payments on liability account)", () => {
    const checkingTx: Transaction = {
      id: "tx_checking_outflow",
      account_id: "acc_checking_1",
      amount: 500,
      date: "2026-10-10",
      authorized_date: null,
      name: "CHASE CREDIT CRD AUTOPAY",
      merchant_name: "Chase",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-10T00:00:00Z",
      updated_at: "2026-10-10T00:00:00Z",
    };

    const checkingAccount: Account = {
      ...creditAccount,
      id: "acc_checking_1",
      type: "depository",
      subtype: "checking",
    };

    const checkingBill: Bill = {
      ...sampleBill,
      accountId: "acc_checking_1",
    };

    // Should return false because payments can only be credited to credit/loan accounts
    assert.equal(isPaymentTransaction(checkingTx, checkingAccount, checkingBill), false);
    const result = guessBillPayment(checkingBill, checkingAccount, [checkingTx]);
    assert.ok(result);
    assert.equal(result.isPaid, false);
  });

  it("returns not paid if bill has no accountId", () => {
    const customBillNoAccount: Bill = {
      ...sampleBill,
      accountId: null,
    };

    const tx: Transaction = {
      id: "tx_auto",
      account_id: "acc_cc_1",
      amount: -500,
      date: "2026-10-10",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-10T00:00:00Z",
      updated_at: "2026-10-10T00:00:00Z",
    };

    const result = guessBillPayment(customBillNoAccount, null, [tx]);
    assert.ok(result);
    assert.equal(result.isPaid, false);
    assert.equal(result.isGuessedPaid, false);
  });

  it("rejects transactions outside the billing cycle window", () => {
    // dueDate is 2026-10-18. 35 days prior is 2026-09-13. A transaction on 2026-08-15 is outside.
    const oldTx: Transaction = {
      id: "tx_old",
      account_id: "acc_cc_1",
      amount: -500,
      date: "2026-08-15",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-08-15T00:00:00Z",
      updated_at: "2026-08-15T00:00:00Z",
    };

    const result = guessBillPayment(sampleBill, creditAccount, [oldTx]);
    assert.ok(result);
    assert.equal(result.isPaid, false);
    assert.equal(result.paidDate, null);
  });

  it("returns null if bill is user-overridden (isPaidOverridden: true)", () => {
    const overriddenBill: Bill = {
      ...sampleBill,
      isPaid: false,
      isPaidOverridden: true,
    };

    const tx: Transaction = {
      id: "tx_auto",
      account_id: "acc_cc_1",
      amount: 500,
      date: "2026-10-10",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_OTHER_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-10T00:00:00Z",
      updated_at: "2026-10-10T00:00:00Z",
    };

    const result = guessBillPayment(overriddenBill, creditAccount, [tx]);
    assert.equal(result, null);
  });

  it("isLoanBill correctly classifies loans vs credit cards", () => {
    assert.equal(isLoanBill({ name: "Home Mortgage", category: "Loans & Mortgages" }, { type: "loan", subtype: "mortgage" }), true);
    assert.equal(isLoanBill({ name: "Tesla Loan", category: "Loans & Mortgages" }, null), true);
    assert.equal(isLoanBill({ name: "Nelnet Student Loan", category: null }, null), true);
    assert.equal(isLoanBill({ name: "Chase Sapphire", category: "Credit Cards" }, { type: "credit", subtype: "credit card" }), false);
    assert.equal(isLoanBill({ name: "Amex Gold", category: null }, { type: "credit", subtype: "credit card" }), false);
  });

  it("loans affiliate payment with current month's bill (unlike CCs with next month)", () => {
    const loanAccount: Account = {
      id: "acc_auto_loan",
      plaid_account_id: "acc_auto_loan",
      user_id: "user_123",
      item_id: "item_auto",
      name: "Tesla Auto Loan",
      official_name: "Tesla Finance",
      mask: "4321",
      type: "loan",
      subtype: "auto",
      current_balance: 450,
      available_balance: null,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    const loanBill: Bill = {
      id: "bill_loan_oct",
      userId: "user_123",
      accountId: "acc_auto_loan",
      name: "Tesla Auto Loan",
      statementAmount: 450,
      minimumAmountDue: 450,
      dueDate: "2026-10-12",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: true,
      category: "Loans & Mortgages",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    // Case 1: Payment made on 2026-10-05 (before due date 2026-10-12, but in current month)
    // For a loan, this SHOULD match because it's affiliated with October's bill!
    const midMonthTx: Transaction = {
      id: "tx_loan_oct5",
      account_id: "acc_auto_loan",
      amount: -450,
      date: "2026-10-05",
      authorized_date: null,
      name: "TESLA FINANCE AUTOPAY",
      merchant_name: "Tesla Finance",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_AUTO_LOAN_PAYMENTS",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-05T00:00:00Z",
      updated_at: "2026-10-05T00:00:00Z",
    };

    const resultOct5 = guessBillPayment(loanBill, loanAccount, [midMonthTx]);
    assert.ok(resultOct5);
    assert.equal(resultOct5.isPaid, true);
    assert.equal(resultOct5.paidDate, "2026-10-05");
    assert.equal(resultOct5.transaction?.id, "tx_loan_oct5");

    // Case 2: Early payment for a 1st-of-the-month loan made 2 days prior (e.g. 2026-09-29 for Oct 1 mortgage)
    const mortgageBill: Bill = {
      ...loanBill,
      id: "bill_mortgage_oct",
      dueDate: "2026-10-01",
    };
    const earlyTx: Transaction = {
      ...midMonthTx,
      id: "tx_early_sep29",
      date: "2026-09-29",
    };
    const resultEarly = guessBillPayment(mortgageBill, loanAccount, [earlyTx]);
    assert.ok(resultEarly);
    assert.equal(resultEarly.isPaid, true);
    assert.equal(resultEarly.paidDate, "2026-09-29");

    // Case 3: Payment made in the next month (2026-11-05) is NOT matched to October's loan bill
    // (In contrast to CCs, where November payment matches October statement)
    const nextMonthTx: Transaction = {
      ...midMonthTx,
      id: "tx_next_month_nov5",
      date: "2026-11-05",
    };
    const resultNextMonth = guessBillPayment(loanBill, loanAccount, [nextMonthTx]);
    assert.ok(resultNextMonth);
    assert.equal(resultNextMonth.isPaid, false); // Next month's payment is for November's bill, not October!
  });
});

describe("BillsService - Automatic payment guessing in getBillsCalendar", () => {
  const creditAccount: Account = {
    id: "acc_sapphire_pay",
    plaid_account_id: "acc_sapphire_pay",
    user_id: "user_123",
    item_id: "item_1",
    name: "Chase Sapphire",
    official_name: "Chase Sapphire Preferred",
    mask: "9999",
    type: "credit",
    subtype: "credit card",
    current_balance: 850,
    available_balance: 4150,
    limit_amount: 5000,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  const paymentTx: Transaction = {
    id: "tx_sapphire_paid",
    account_id: "acc_sapphire_pay",
    amount: -850,
    date: "2026-10-22",
    authorized_date: null,
    name: "CHASE CREDIT CRD AUTOPAY",
    merchant_name: "Chase",
    category: "LOAN_PAYMENTS",
    category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
    pending: false,
    payment_channel: "online",
    iso_currency_code: "USD",
    notes: null,
    created_at: "2026-10-22T00:00:00Z",
    updated_at: "2026-10-22T00:00:00Z",
  };

  it("automatically marks derived bill paid when payment transaction exists", async () => {
    const mockDb = createMockDb({
      getAccounts: async () => [creditAccount],
      getBills: async () => [],
      getTransactionsForAccount: async (accId) => {
        if (accId === "acc_sapphire_pay") return [paymentTx];
        return [];
      },
    });

    const service = new BillsService(mockDb);
    const calendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-25T00:00:00Z"));

    assert.equal(calendar.bills.length, 1);
    const bill = calendar.bills[0];
    assert.equal(bill.isPaid, true);
    assert.equal(bill.status, "paid");
    assert.equal(bill.isGuessedPaid, true);
    assert.equal(bill.paidDate, "2026-10-22");
    assert.deepEqual(bill.paidTransactionIds, ["tx_sapphire_paid"]);
    assert.equal(bill.paidTransactions?.length, 1);
    assert.equal(bill.paidTransactions?.[0].id, "tx_sapphire_paid");
    assert.equal(calendar.summary.paidCount, 1);
    assert.equal(calendar.summary.totalPaidThisMonth, 850);
  });

  it("user override: marking bill unpaid suppresses automatic guess", async () => {
    let storedBills: Bill[] = [];
    const mockDb = createMockDb({
      getAccounts: async () => [creditAccount],
      getAccount: async () => creditAccount,
      getBills: async () => storedBills,
      getTransactionsForAccount: async () => [paymentTx],
      upsertBill: async (b) => {
        const saved: Bill = {
          id: b.id || "persisted_bill_1",
          userId: b.userId,
          accountId: b.accountId || null,
          name: b.name,
          statementAmount: b.statementAmount,
          minimumAmountDue: b.minimumAmountDue || null,
          dueDate: b.dueDate,
          isPaid: Boolean(b.isPaid),
          paidDate: b.paidDate || null,
          isPaidOverridden: b.isPaidOverridden ?? true,
          paidTransactionIds: b.paidTransactionIds || [],
          autoPayEnabled: false,
          category: b.category || "Credit Cards",
          notes: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        storedBills = [saved];
        return saved;
      },
    });

    const service = new BillsService(mockDb);

    // Initial load: guessed as paid
    const initialCalendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-25T00:00:00Z"));
    assert.equal(initialCalendar.bills[0].isPaid, true);

    // User explicitly marks bill as unpaid
    const derivedBillId = initialCalendar.bills[0].id;
    await service.markBillPaid("user_123", derivedBillId, false);

    // Reload calendar: must stay unpaid because of user override!
    const reloadedCalendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-25T00:00:00Z"));
    assert.equal(reloadedCalendar.bills.length, 1);
    const billAfterOverride = reloadedCalendar.bills[0];
    assert.equal(billAfterOverride.isPaid, false);
    assert.equal(billAfterOverride.isPaidOverridden, true);
    assert.equal(billAfterOverride.isGuessedPaid, false);
    assert.deepEqual(billAfterOverride.paidTransactionIds, []);
    assert.equal(billAfterOverride.paidTransactions?.length, 0);
    assert.notEqual(billAfterOverride.status, "paid");
    assert.equal(reloadedCalendar.summary.paidCount, 0);
  });

  it("user marks bill paid with explicit linked transaction vs nullable without transaction", async () => {
    let storedBills: Bill[] = [];
    const mockDb = createMockDb({
      getAccounts: async () => [creditAccount],
      getAccount: async () => creditAccount,
      getBills: async () => storedBills,
      getTransactionsForAccount: async () => [paymentTx],
      upsertBill: async (b) => {
        const saved: Bill = {
          id: b.id || "persisted_bill_manual",
          userId: b.userId,
          accountId: b.accountId || null,
          name: b.name,
          statementAmount: b.statementAmount,
          minimumAmountDue: b.minimumAmountDue || null,
          dueDate: b.dueDate,
          isPaid: Boolean(b.isPaid),
          paidDate: b.paidDate || null,
          isPaidOverridden: b.isPaidOverridden ?? true,
          paidTransactionIds: b.paidTransactionIds || [],
          autoPayEnabled: false,
          category: b.category || "Credit Cards",
          notes: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        storedBills = [saved];
        return saved;
      },
      markBillPaid: async (id, userId, isPaid, paidDate, isPaidOverridden = true, paidTransactionIds = []) => {
        const existing = storedBills.find((b) => b.id === id);
        if (existing) {
          existing.isPaid = isPaid;
          existing.paidDate = paidDate || null;
          existing.isPaidOverridden = isPaidOverridden;
          existing.paidTransactionIds = paidTransactionIds;
          return existing;
        }
        return {} as Bill;
      },
    });

    const service = new BillsService(mockDb);

    // 1. Mark paid with transaction linked
    await service.markBillPaid("user_123", "derived_acc_sapphire_pay_2026-10-18", true, "2026-10-12", true, ["tx_sapphire_paid"]);
    const calWithTx = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-15T00:00:00Z"));
    assert.equal(calWithTx.bills[0].isPaid, true);
    assert.deepEqual(calWithTx.bills[0].paidTransactionIds, ["tx_sapphire_paid"]);
    assert.equal(calWithTx.bills[0].paidTransactions?.length, 1);

    // 2. Mark paid without transaction (nullable)
    await service.markBillPaid("user_123", calWithTx.bills[0].id, true, "2026-10-14", true, []);
    const calWithoutTx = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-15T00:00:00Z"));
    assert.equal(calWithoutTx.bills[0].isPaid, true);
    assert.deepEqual(calWithoutTx.bills[0].paidTransactionIds, []);
    assert.equal(calWithoutTx.bills[0].paidTransactions?.length, 0);
  });

  it("enforces single-use payment transaction across multiple bills", async () => {
    const singlePayTx: Transaction = {
      id: "tx_only_one",
      account_id: "acc_sapphire_pay",
      amount: -500,
      date: "2026-10-22",
      authorized_date: null,
      name: "CHASE CREDIT CRD AUTOPAY",
      merchant_name: "Chase",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-22T00:00:00Z",
      updated_at: "2026-10-22T00:00:00Z",
    };

    const storedBill1: Bill = {
      id: "bill_early",
      userId: "user_123",
      accountId: "acc_sapphire_pay",
      name: "Chase Sapphire (Early Statement)",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-10-05",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    const storedBill2: Bill = {
      id: "bill_late",
      userId: "user_123",
      accountId: "acc_sapphire_pay",
      name: "Chase Sapphire (Late Statement)",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-10-18",
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [creditAccount],
      getBills: async () => [storedBill1, storedBill2],
      getTransactionsForAccount: async () => [singlePayTx],
    });

    const service = new BillsService(mockDb);
    const calendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-25T00:00:00Z"));

    assert.equal(calendar.bills.length, 2);
    const early = calendar.bills.find((b) => b.id === "bill_early");
    const late = calendar.bills.find((b) => b.id === "bill_late");

    // Early statement gets the payment transaction
    assert.equal(early?.isPaid, true);
    assert.deepEqual(early?.paidTransactionIds, ["tx_only_one"]);

    // Late statement CANNOT claim the same payment transaction
    assert.equal(late?.isPaid, false);
    assert.deepEqual(late?.paidTransactionIds, []);

    assert.equal(calendar.summary.paidCount, 1);
  });

  it("automatically marks bill as paid in getBillsCalendar when statementAmount is zero or less", async () => {
    const zeroBalanceCreditAccount: Account = {
      ...creditAccount,
      id: "acc_zero_bal",
      current_balance: 0,
      next_payment_due_date: "2026-10-18",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [zeroBalanceCreditAccount],
      getBills: async () => [],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    const calendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-25T00:00:00Z"));

    assert.equal(calendar.bills.length, 1);
    const bill = calendar.bills[0];
    assert.equal(bill.isPaid, true);
    assert.equal(bill.status, "paid");
    assert.equal(bill.isGuessedPaid, true);
    assert.equal(calendar.summary.paidCount, 1);
  });
});

describe("BillsService - writeThroughBillStatus validates complete screen shape and updates cache", () => {
  it("updates bill payment status, links transactions, and recomputes summary metrics in cached calendar", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-10T12:00:00Z"));
    try {
    screenCache.clear();

    const mockPayTx: Transaction = {
      id: "tx_pay_1",
      account_id: "acc_sapphire",
      amount: -500,
      date: "2026-10-12",
      authorized_date: null,
      name: "AUTOPAY PAYMENT",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-12T00:00:00.000Z",
      updated_at: "2026-10-12T00:00:00.000Z",
    };

    const initialCalendar: BillsCalendarData = {
      month: "2026-10",
      bills: [
        {
          id: "bill_1",
          userId: "user_1",
          accountId: "acc_sapphire",
          name: "Chase Sapphire Preferred",
          statementAmount: 500,
          minimumAmountDue: 35,
          dueDate: "2026-10-20",
          isPaid: false,
          paidDate: null,
          isPaidOverridden: false,
          paidTransactionIds: [],
          autoPayEnabled: false,
          category: "Credit Cards",
          notes: "Monthly credit card bill",
          createdAt: "2026-10-01T00:00:00.000Z",
          updatedAt: "2026-10-01T00:00:00.000Z",
          status: "upcoming",
          daysRemaining: 10,
          isGuessedPaid: false,
          paidTransactions: [],
          account: {
            id: "acc_sapphire",
            name: "Chase Sapphire",
            official_name: "Chase Sapphire Preferred",
            mask: "4321",
            type: "credit",
            subtype: "credit card",
            colorGradient: "from-blue-600 to-indigo-700",
          },
        },
        {
          id: "bill_2",
          userId: "user_1",
          accountId: "acc_mortgage",
          name: "Home Mortgage",
          statementAmount: 2000,
          minimumAmountDue: 2000,
          dueDate: "2026-10-25",
          isPaid: false,
          paidDate: null,
          isPaidOverridden: false,
          paidTransactionIds: [],
          autoPayEnabled: false,
          category: "Loans & Mortgages",
          notes: null,
          createdAt: "2026-10-01T00:00:00.000Z",
          updatedAt: "2026-10-01T00:00:00.000Z",
          status: "upcoming",
          daysRemaining: 15,
          isGuessedPaid: false,
          paidTransactions: [],
          account: {
            id: "acc_mortgage",
            name: "Home Mortgage",
            official_name: "Rocket Mortgage",
            mask: "9988",
            type: "loan",
            subtype: "mortgage",
            colorGradient: null,
          },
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
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
      },
    };

    screenCache.set("user_1", "bills:2026-10", initialCalendar);

    // 1. Write through: Mark bill_1 as paid with linked transaction
    const updated = billsService.writeThroughBillStatus(
      "user_1",
      "bill_1",
      true,
      "2026-10-12",
      true,
      ["tx_pay_1"],
      undefined,
      [mockPayTx]
    );
    assert.equal(updated, true);

    const reloaded = screenCache.get<BillsCalendarData>("user_1", "bills:2026-10");
    assert.ok(reloaded);

    // Validate complete shape preservation: month, bills, summary, notificationSettings
    assert.equal(reloaded.month, "2026-10");
    assert.equal(reloaded.bills.length, 2);
    assert.equal(reloaded.notificationSettings.id, "notif_1");
    assert.equal(reloaded.notificationSettings.leadDays, 3);
    assert.equal(reloaded.notificationSettings.enabled, true);

    // Validate bill_1 updated fields
    const bill1 = reloaded.bills[0];
    assert.equal(bill1.id, "bill_1");
    assert.equal(bill1.isPaid, true);
    assert.equal(bill1.paidDate, "2026-10-12");
    assert.equal(bill1.status, "paid");
    assert.equal(bill1.isPaidOverridden, true);
    assert.equal(bill1.isGuessedPaid, false);
    assert.deepEqual(bill1.paidTransactionIds, ["tx_pay_1"]);
    assert.equal(bill1.paidTransactions?.length, 1);
    assert.equal(bill1.paidTransactions?.[0].id, "tx_pay_1");
    assert.equal(bill1.account?.name, "Chase Sapphire");

    // Validate recomputed summary metrics
    assert.equal(reloaded.summary.totalStatementDue, 2500);
    assert.equal(reloaded.summary.totalMinimumDue, 2035);
    assert.equal(reloaded.summary.totalPaidThisMonth, 500);
    assert.equal(reloaded.summary.paidCount, 1);
    assert.equal(reloaded.summary.upcomingCount, 1);
    assert.equal(reloaded.summary.nextBillDue?.id, "bill_2");

    // 2. Write through: Mark bill_1 back to unpaid
    billsService.writeThroughBillStatus("user_1", "bill_1", false, null, true, []);
    const unpaidReloaded = screenCache.get<BillsCalendarData>("user_1", "bills:2026-10");
    assert.ok(unpaidReloaded);

    const unpaidBill1 = unpaidReloaded.bills[0];
    assert.equal(unpaidBill1.isPaid, false);
    assert.equal(unpaidBill1.paidDate, null);
    assert.deepEqual(unpaidBill1.paidTransactionIds, []);
    assert.equal(unpaidBill1.paidTransactions?.length, 0);
    assert.notEqual(unpaidBill1.status, "paid");

    assert.equal(unpaidReloaded.summary.paidCount, 0);
    assert.equal(unpaidReloaded.summary.totalPaidThisMonth, 0);
    assert.equal(unpaidReloaded.summary.upcomingCount, 2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("updates derived bill id when persisted record is returned", () => {
    screenCache.clear();

    const initialCalendar: BillsCalendarData = {
      month: "2026-10",
      bills: [
        {
          id: "derived_acc_sapphire_2026-10-20",
          userId: "user_1",
          accountId: "acc_sapphire",
          name: "Chase Sapphire Preferred",
          statementAmount: 500,
          minimumAmountDue: 35,
          dueDate: "2026-10-20",
          isPaid: false,
          paidDate: null,
          isPaidOverridden: false,
          paidTransactionIds: [],
          autoPayEnabled: false,
          category: "Credit Cards",
          notes: null,
          createdAt: "2026-10-01T00:00:00.000Z",
          updatedAt: "2026-10-01T00:00:00.000Z",
          status: "upcoming",
          daysRemaining: 10,
          isGuessedPaid: false,
          paidTransactions: [],
        },
      ],
      summary: {
        totalStatementDue: 500,
        totalMinimumDue: 35,
        totalPaidThisMonth: 0,
        upcomingCount: 1,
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
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
      },
    };

    screenCache.set("user_1", "bills:2026-10", initialCalendar);

    // Write through with newly persisted bill ID
    const updated = billsService.writeThroughBillStatus(
      "user_1",
      "derived_acc_sapphire_2026-10-20",
      true,
      "2026-10-18",
      true,
      [],
      { id: "persisted_db_bill_999", accountId: "acc_sapphire", dueDate: "2026-10-20" }
    );
    assert.equal(updated, true);

    const reloaded = screenCache.get<BillsCalendarData>("user_1", "bills:2026-10");
    assert.ok(reloaded);
    assert.equal(reloaded.bills[0].id, "persisted_db_bill_999");
    assert.equal(reloaded.bills[0].isPaid, true);
    assert.equal(reloaded.bills[0].status, "paid");
    assert.equal(reloaded.summary.paidCount, 1);
    assert.equal(reloaded.summary.totalPaidThisMonth, 500);
  });
});

describe("BillsService - 1-Month Prediction Horizon & Amount Calculations (RYO-148)", () => {
  it("isMonthWithinHorizon allows past months, current month, and up to 1 month ahead", () => {
    // Current month is Nov 2026
    const refMonth = "2026-11";
    expect(isMonthWithinHorizon("2026-09", refMonth, 1)).toBe(true);
    expect(isMonthWithinHorizon("2026-10", refMonth, 1)).toBe(true);
    expect(isMonthWithinHorizon("2026-11", refMonth, 1)).toBe(true);
    expect(isMonthWithinHorizon("2026-12", refMonth, 1)).toBe(true); // M+1
    expect(isMonthWithinHorizon("2027-01", refMonth, 1)).toBe(false); // M+2 is rejected
    expect(isMonthWithinHorizon("2027-02", refMonth, 1)).toBe(false);
  });

  it("limits bill prediction to at most 1 month ahead in getBillsCalendar", async () => {
    const mockDb = createMockDb({
      getAccounts: async () => [
        {
          ...mockCreditAccount,
          id: "acc_cc_1",
          current_balance: 450,
          next_payment_due_date: "2026-11-18",
        },
      ],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-15T12:00:00Z");

    // Current month (Nov 2026): predicted bill generated from live liability
    const novCalendar = await service.getBillsCalendar("user_123", "2026-11", now);
    expect(novCalendar.bills.length).toBe(1);
    expect(novCalendar.bills[0].dueDate.startsWith("2026-11")).toBe(true);

    // 1 Month ahead (Dec 2026): predicted bill generated when liability matches
    const mockDbDec = createMockDb({
      getAccounts: async () => [
        {
          ...mockCreditAccount,
          id: "acc_cc_1",
          current_balance: 450,
          next_payment_due_date: "2026-12-18",
        },
      ],
      getBills: async () => [],
    });
    const serviceDec = new BillsService(mockDbDec);
    const decCalendar = await serviceDec.getBillsCalendar("user_123", "2026-12", now);
    expect(decCalendar.bills.length).toBe(1);
    expect(decCalendar.bills[0].dueDate.startsWith("2026-12")).toBe(true);

    // 2 Months ahead (Jan 2027): NO predicted bills generated
    const mockDbJan = createMockDb({
      getAccounts: async () => [
        {
          ...mockCreditAccount,
          id: "acc_cc_1",
          current_balance: 450,
          next_payment_due_date: "2027-01-18",
        },
      ],
      getBills: async () => [],
    });
    const serviceJan = new BillsService(mockDbJan);
    const janCalendar = await serviceJan.getBillsCalendar("user_123", "2027-01", now);
    expect(janCalendar.bills.length).toBe(0);
  });

  it("derives consistent loan monthly installment amount from previous bill history", () => {
    const loanAccount: Account = {
      ...mockLoanAccount,
      id: "acc_loan_mortgage",
      current_balance: 450000, // Total remaining principal
      next_payment_due_date: "2026-11-01",
    };

    const previousBills: Bill[] = [
      {
        id: "bill_oct_mortgage",
        userId: "user_123",
        accountId: "acc_loan_mortgage",
        name: "Mortgage Loan",
        statementAmount: 2450.75, // Regular monthly payment
        minimumAmountDue: 2450.75,
        dueDate: "2026-10-01",
        dueDateOverride: null,
        isPaid: true,
        paidDate: "2026-10-01",
        isPaidOverridden: false,
        isDueDateOverridden: false,
        paidTransactionIds: [],
        autoPayEnabled: false,
        notes: null,
        category: "Loans & Mortgages",
        createdAt: "2026-10-01",
        updatedAt: "2026-10-01",
      },
    ];

    const monthlyAmt = deriveLoanMonthlyAmount(loanAccount, previousBills);
    expect(monthlyAmt).toBe(2450.75);
  });

  it("derives loan monthly amount from past payment transactions when previous bills store full balance", () => {
    const mortgageAccount: Account = {
      ...mockLoanAccount,
      id: "acc_loan_mortgage",
      name: "Plaid Mortgage",
      subtype: "mortgage",
      current_balance: 56302.06, // Total mortgage balance
      next_payment_due_date: "2026-11-01",
    };

    // Stored bill erroneously saved the entire mortgage balance
    const badBills: Bill[] = [
      {
        id: "bill_old_mortgage",
        userId: "user_123",
        accountId: "acc_loan_mortgage",
        name: "Plaid Mortgage",
        statementAmount: 56302.06,
        minimumAmountDue: 56302.06,
        dueDate: "2026-10-01",
        dueDateOverride: null,
        isPaid: false,
        paidDate: null,
        isPaidOverridden: false,
        isDueDateOverridden: false,
        paidTransactionIds: [],
        autoPayEnabled: false,
        notes: null,
        category: "Loans & Mortgages",
        createdAt: "2026-10-01",
        updatedAt: "2026-10-01",
      },
    ];

    const pastTransactions: Transaction[] = [
      {
        id: "tx_mortgage_pmt",
        account_id: "acc_checking_1",
        amount: 1840,
        date: "2026-07-15",
        authorized_date: null,
        name: "PORTFOLIO LINE PAYMENT",
        merchant_name: null,
        category: "LOAN_PAYMENTS",
        category_detailed: "LOAN_PAYMENTS_MORTGAGE_PAYMENT",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-07-15",
        updated_at: "2026-07-15",
      },
    ];

    const monthlyAmt = deriveLoanMonthlyAmount(mortgageAccount, badBills, pastTransactions);
    expect(monthlyAmt).toBe(1840);
  });

  it("getBillsCalendar corrects loan bills with full principal balance using liability data", async () => {
    const mortgageAccount: Account = {
      ...mockLoanAccount,
      id: "acc_loan_mortgage",
      name: "Plaid Mortgage",
      subtype: "mortgage",
      current_balance: 56302.06,
      next_payment_due_date: "2026-11-01",
      next_payment_amount: 1840,
      minimum_payment_amount: 1840,
    };

    const checkingAccount: Account = {
      id: "acc_checking_1",
      plaid_account_id: "acc_checking_1",
      user_id: "user_123",
      item_id: "item_chk",
      name: "Cash Management",
      official_name: "Checking",
      mask: "1234",
      type: "depository",
      subtype: "checking",
      current_balance: 10000,
      available_balance: 10000,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: null,
      created_at: "2026-01-01",
      updated_at: "2026-01-01",
    };

    // Stored bill with full principal balance
    const storedMortgageBill: Bill = {
      id: "bill_mortgage_nov",
      userId: "user_123",
      accountId: "acc_loan_mortgage",
      name: "Plaid Mortgage",
      statementAmount: 56302.06,
      minimumAmountDue: 56302.06,
      dueDate: "2026-11-01",
      dueDateOverride: null,
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      notes: null,
      category: "Loans & Mortgages",
      createdAt: "2026-10-01",
      updatedAt: "2026-10-01",
    };

    const pastTransactions: Transaction[] = [
      {
        id: "tx_mortgage_pmt",
        account_id: "acc_checking_1",
        amount: 1840,
        date: "2026-07-15",
        authorized_date: null,
        name: "PORTFOLIO LINE PAYMENT",
        merchant_name: null,
        category: "LOAN_PAYMENTS",
        category_detailed: "LOAN_PAYMENTS_MORTGAGE_PAYMENT",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-07-15",
        updated_at: "2026-07-15",
      },
    ];

    const mockDb = createMockDb({
      getAccounts: async () => [mortgageAccount, checkingAccount],
      getBills: async () => [storedMortgageBill],
      getTransactionsForAccount: async (accId) => {
        if (accId === "acc_checking_1") return pastTransactions;
        return [];
      },
    });

    const service = new BillsService(mockDb);
    const calendar = await service.getBillsCalendar("user_123", "2026-11", new Date("2026-11-15T12:00:00Z"));

    expect(calendar.bills.length).toBe(1);
    const loanBill = calendar.bills[0];
    expect(loanBill.statementAmount).toBe(1840);
    expect(loanBill.minimumAmountDue).toBe(1840);
  });

  it("derives revolving credit card bill amount by summing non-payment transactions in the billing cycle", () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_cc_custom",
      current_balance: 320,
      next_payment_due_date: null,
    };

    const transactions: Transaction[] = [
      // Prior to cycle start (Sep 22): should be excluded
      {
        id: "tx_old",
        account_id: "acc_cc_custom",
        amount: 80,
        date: "2026-09-22",
        authorized_date: null,
        name: "Old Supermarket",
        merchant_name: null,
        category: "Food and Drink",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-22",
        updated_at: "2026-09-22",
      },
      // Statement cycle purchases & refund (between Sep 22 exclusive and Oct 22 inclusive)
      {
        id: "tx_cycle_1",
        account_id: "acc_cc_custom",
        amount: 120.5,
        date: "2026-09-28",
        authorized_date: null,
        name: "Grocery Store",
        merchant_name: null,
        category: "Food and Drink",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-28",
        updated_at: "2026-09-28",
      },
      {
        id: "tx_cycle_2",
        account_id: "acc_cc_custom",
        amount: 45.25,
        date: "2026-10-22",
        authorized_date: null,
        name: "Coffee Shop",
        merchant_name: null,
        category: "Food and Drink",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-10-22",
        updated_at: "2026-10-22",
      },
      // Merchant refund inside cycle: should subtract from statement balance
      {
        id: "tx_refund",
        account_id: "acc_cc_custom",
        amount: -15.25,
        date: "2026-10-12",
        authorized_date: null,
        name: "Amazon Return",
        merchant_name: "Amazon",
        category: "Shops",
        category_detailed: null,
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-10-12",
        updated_at: "2026-10-12",
      },
      // Payment transaction made inside cycle: should NOT affect statement balance
      {
        id: "tx_payment",
        account_id: "acc_cc_custom",
        amount: -80,
        date: "2026-10-15",
        authorized_date: null,
        name: "AUTOMATIC PAYMENT - THANK YOU",
        merchant_name: null,
        category: "Payment",
        category_detailed: null,
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-10-15",
        updated_at: "2026-10-15",
      },
      // Purchase after statement closing date (Oct 22): belongs to next cycle, should be excluded
      {
        id: "tx_next_cycle",
        account_id: "acc_cc_custom",
        amount: 99.99,
        date: "2026-10-28",
        authorized_date: null,
        name: "Electronics",
        merchant_name: null,
        category: "Shops",
        category_detailed: null,
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-10-28",
        updated_at: "2026-10-28",
      },
    ];

    const amount = deriveCreditCardBillAmount(ccAccount, "2026-11-22", "2026-10-22", transactions);
    expect(amount).toBe(150.5); // 120.50 + 45.25 - 15.25
    expect(deriveCreditCardBillAmount(ccAccount, "2026-11-22", "2026-10-22", [])).toBe(0);
  });

  it("updates credit card statement amount dynamically in getBillsCalendar from liability data", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_cc_cycle_test",
      name: "Sapphire Card",
      current_balance: 500,
      next_payment_due_date: "2026-11-18",
      next_payment_amount: 142.85,
      minimum_payment_amount: 25,
    };

    const previousOctBill: Bill = {
      id: "bill_oct_prev",
      userId: "user_123",
      accountId: "acc_cc_cycle_test",
      name: "Sapphire Card",
      statementAmount: 300,
      minimumAmountDue: 25,
      dueDate: "2026-10-18",
      dueDateOverride: null,
      isPaid: true,
      paidDate: "2026-10-18",
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      notes: null,
      category: "Credit Cards",
      createdAt: "2026-10-01",
      updatedAt: "2026-10-01",
    };

    const cyclePurchaseTx: Transaction = {
      id: "tx_cycle_grocery",
      account_id: "acc_cc_cycle_test",
      amount: 142.85,
      date: "2026-11-04",
      authorized_date: null,
      name: "Trader Joe's",
      merchant_name: "Trader Joe's",
      category: "Food and Drink",
      category_detailed: "Food and Drink, Groceries",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-11-04",
      updated_at: "2026-11-04",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount],
      getBills: async () => [previousOctBill],
      getTransactionsForAccount: async (accId) => {
        if (accId === "acc_cc_cycle_test") return [cyclePurchaseTx];
        return [];
      },
    });

    const service = new BillsService(mockDb);
    const calendar = await service.getBillsCalendar("user_123", "2026-11", new Date("2026-11-10T12:00:00Z"));

    expect(calendar.bills.length).toBe(1);
    const novBill = calendar.bills[0];
    expect(novBill.dueDate.startsWith("2026-11")).toBe(true);
    // Calculated dynamically from liability data
    expect(novBill.statementAmount).toBe(142.85);
    expect(novBill.minimumAmountDue).toBe(25); // Math.max(25, 142.85 * 0.02)
  });

  it("calculates correct summary counts and amounts across multiple bill statuses", async () => {
    const loanAccount: Account = {
      ...mockLoanAccount,
      id: "acc_loan_summary",
      name: "Auto Loan",
      official_name: "Tesla Auto Loan",
      current_balance: 15000,
      next_payment_due_date: "2026-11-12",
      next_payment_amount: 350,
      minimum_payment_amount: 350,
    };

    const prevLoanBill: Bill = {
      id: "prev_loan",
      userId: "user_123",
      accountId: "acc_loan_summary",
      name: "Auto Loan",
      statementAmount: 350,
      minimumAmountDue: 350,
      dueDate: "2026-10-12",
      dueDateOverride: null,
      isPaid: true,
      paidDate: "2026-10-12",
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      notes: null,
      category: "Loans & Mortgages",
      createdAt: "2026-10-01",
      updatedAt: "2026-10-01",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [loanAccount],
      getBills: async () => [prevLoanBill],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    // Auto Loan resolves due date to 12th. When today is Nov 10th:
    // Days remaining = 12 - 10 = 2 -> status = "due_soon"
    const calendar = await service.getBillsCalendar("user_123", "2026-11", new Date("2026-11-10T12:00:00Z"));

    expect(calendar.bills.length).toBe(1);
    const bill = calendar.bills[0];
    expect(bill.statementAmount).toBe(350);
    expect(bill.status).toBe("due_soon");
    expect(calendar.summary.totalStatementDue).toBe(350);
    expect(calendar.summary.dueSoonCount).toBe(1);
    expect(calendar.summary.nextBillDue?.id).toBe(bill.id);
  });

  it("persists statement closing date and source on bill when user updates due date for an account bill", async () => {
    let savedBill: Bill | null = null;
    const mockDb = createMockDb({
      getAccount: async () => mockCreditAccount,
      getBill: async () => null,
      upsertBill: async (b) => {
        savedBill = {
          ...b,
          id: b.id || "persisted_bill",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
        return savedBill;
      },
    });

    const service = new BillsService(mockDb);
    // User updates due date on a derived bill for mockCreditAccount
    const derivedBillId = `derived_${mockCreditAccount.id}_2026-11-18`;
    const updated = await service.updateBillDueDate("user_123", derivedBillId, "2026-11-25");

    expect(updated).toBeTruthy();
    expect(updated.accountId).toBe(mockCreditAccount.id);
    expect(updated.dueDate).toBe("2026-11-25");
    expect(updated.statementDate).toBe("2026-10-25");
    expect(updated.source).toBe("manual");
    expect(savedBill).toBeTruthy();
    expect(savedBill!.statementDate).toBe("2026-10-25");
    expect(savedBill!.source).toBe("manual");
  });

  it("treats past statementDate as finalized directly on the bill without querying statement table", async () => {
    const mockDb = createMockDb({
      getAccounts: async () => [
        {
          ...mockCreditAccount,
          next_payment_due_date: "2026-10-18",
        },
      ],
      getBills: async () => [],
    });

    const service = new BillsService(mockDb);
    // Viewed with reference date in October (2026-10-15 >= statementDate 2026-09-18)
    const calendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-15T12:00:00Z"));

    expect(calendar.bills.length).toBe(1);
    expect(calendar.bills[0].statementDate).toBe("2026-09-18");
    expect(calendar.bills[0].isFinalized).toBe(true);
  });

  it("stored unpaid account bills maintain statement attributes directly on the bill entity", async () => {
    const storedBill: Bill = {
      id: "stored_bill_correct",
      userId: "user_123",
      accountId: mockCreditAccount.id,
      name: "Chase Sapphire",
      statementAmount: 412.35,
      minimumAmountDue: 25,
      dueDate: "2026-10-18",
      dueDateOverride: null,
      statementDate: "2026-09-18",
      source: "transaction_derived",
      isFinalized: true,
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount],
      getBills: async () => [storedBill],
    });

    const service = new BillsService(mockDb);
    const calendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-15T12:00:00Z"));

    expect(calendar.bills.length).toBe(1);
    const bill = calendar.bills[0];
    expect(bill.statementAmount).toBe(412.35);
    expect(bill.minimumAmountDue).toBe(25);
    expect(bill.statementDate).toBe("2026-09-18");
    expect(bill.source).toBe("transaction_derived");
    expect(bill.isFinalized).toBe(true);
  });

  it("plots bill from payment transaction when no live liability exists, and allows editing due date while preserving payment transaction", async () => {
    const ccAccountNoLiability: Account = {
      ...mockCreditAccount,
      id: "acc_payment_driven",
      name: "Apple Card",
      current_balance: 300,
      next_payment_due_date: null, // No live liability!
    };

    const paymentTx: Transaction = {
      id: "tx_apple_pay_1",
      account_id: "acc_payment_driven",
      amount: -150,
      date: "2026-10-14",
      authorized_date: null,
      name: "APPLE CARD AUTOPAY PAYMENT",
      merchant_name: "Apple",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-14T00:00:00Z",
      updated_at: "2026-10-14T00:00:00Z",
    };

    let storedBills: Bill[] = [];
    const mockDb = createMockDb({
      getAccounts: async () => [ccAccountNoLiability],
      getAccount: async () => ccAccountNoLiability,
      getBills: async () => storedBills,
      getTransactionsForAccount: async (accId) => {
        if (accId === "acc_payment_driven") return [paymentTx];
        return [];
      },
      upsertBill: async (input) => {
        const saved = {
          ...input,
          id: input.id || "persisted_apple_bill",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
        storedBills = [saved];
        return saved;
      },
    });

    const service = new BillsService(mockDb);
    // 1. Initial calendar: plotted on payment transaction date (2026-10-14), auto-marked paid
    const calendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-20T12:00:00Z"));
    expect(calendar.bills.length).toBe(1);
    const initialBill = calendar.bills[0];
    expect(initialBill.dueDate).toBe("2026-10-14");
    expect(initialBill.isPaid).toBe(true);
    expect(initialBill.status).toBe("paid");
    expect(initialBill.paidTransactionIds).toEqual(["tx_apple_pay_1"]);

    // 2. User edits due date override to 2026-10-25 (actual statement due date)
    const updated = await service.updateBillDueDate("user_123", initialBill.id, "2026-10-25");
    expect(updated.dueDate).toBe("2026-10-25");
    expect(updated.isPaid).toBe(true);
    expect(updated.paidTransactionIds).toEqual(["tx_apple_pay_1"]);

    // 3. Reload calendar: bill reflects the new override date, remains paid, and keeps linked transaction
    screenCache.clear();
    const reloadedCalendar = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-10-20T12:00:00Z"));
    expect(reloadedCalendar.bills.length).toBe(1);
    const reloadedBill = reloadedCalendar.bills[0];
    expect(reloadedBill.dueDate).toBe("2026-10-25");
    expect(reloadedBill.isPaid).toBe(true);
    expect(reloadedBill.status).toBe("paid");
    expect(reloadedBill.paidTransactionIds).toEqual(["tx_apple_pay_1"]);
  });
});

describe("BillsService - Simplified Statement & Bill Tracking from Liability Data (RYO-152)", () => {
  it("account row includes liability data and updates when that value changes to recompute bills", async () => {
    let currentAccount: Account = {
      ...mockCreditAccount,
      id: "acc_dynamic_liability",
      name: "Chase Sapphire Preferred",
      current_balance: 1500,
      next_payment_due_date: "2026-11-20",
      next_payment_amount: 1200.5,
      minimum_payment_amount: 35.0,
      last_payment_amount: 200.0,
      last_payment_date: "2026-10-18",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [currentAccount],
      getBills: async () => [],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-15T12:00:00Z");

    // 1. Initial calendar pulls due_date and amount due from initial liability data
    const cal1 = await service.getBillsCalendar("user_123", "2026-11", now);
    expect(cal1.bills.length).toBe(1);
    expect(cal1.bills[0].dueDate).toBe("2026-11-20");
    expect(cal1.bills[0].statementAmount).toBe(1200.5);
    expect(cal1.bills[0].minimumAmountDue).toBe(35.0);

    // 2. Account liability data updates (e.g. statement updates from bank)
    currentAccount = {
      ...currentAccount,
      next_payment_due_date: "2026-11-23",
      next_payment_amount: 1450.75,
      minimum_payment_amount: 40.0,
      last_payment_amount: 250.0,
      last_payment_date: "2026-10-20",
    };

    screenCache.clear();
    const cal2 = await service.getBillsCalendar("user_123", "2026-11", now);
    expect(cal2.bills.length).toBe(1);
    expect(cal2.bills[0].dueDate).toBe("2026-11-23");
    expect(cal2.bills[0].statementAmount).toBe(1450.75);
    expect(cal2.bills[0].minimumAmountDue).toBe(40.0);
  });

  it("statement pulls from liability data when the month in question is the liability month", async () => {
    const accountWithLiability: Account = {
      ...mockCreditAccount,
      id: "acc_stmt_liability",
      name: "Amex Gold",
      current_balance: 3200,
      next_payment_due_date: "2026-11-15",
      next_payment_amount: 2850.25,
      minimum_payment_amount: 50.0,
      last_payment_amount: 300.0,
      last_payment_date: "2026-10-15",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithLiability],
      getBills: async () => [],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-10T12:00:00Z");

    const cal = await service.getBillsCalendar("user_123", "2026-11", now);
    expect(cal.bills.length).toBe(1);
    expect(cal.bills[0].statementAmount).toBe(2850.25);
    expect(cal.bills[0].minimumAmountDue).toBe(50.0);
    expect(cal.bills[0].dueDate).toBe("2026-11-15");
    expect(cal.bills[0].statementDate).toBe("2026-10-15");
    expect(cal.bills[0].source).toBe("plaid_liability");
    expect(cal.bills[0].isFinalized).toBe(true);
  });

  it("loan accounts use minimumPaymentAmount from liability for statement and bill tracking", async () => {
    const loanWithLiability: Account = {
      ...mockLoanAccount,
      id: "acc_loan_liability_test",
      name: "Mortgage Loan",
      type: "loan",
      subtype: "mortgage",
      current_balance: 320000,
      next_payment_due_date: "2026-11-01",
      next_payment_amount: 2150.0,
      minimum_payment_amount: 2150.0,
    };

    const mockDb = createMockDb({
      getAccounts: async () => [loanWithLiability],
      getBills: async () => [],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-05T12:00:00Z");

    const cal = await service.getBillsCalendar("user_123", "2026-11", now);
    expect(cal.bills.length).toBe(1);
    const bill = cal.bills[0];
    expect(bill.statementAmount).toBe(2150.0);
    expect(bill.minimumAmountDue).toBe(2150.0);
    expect(bill.dueDate).toBe("2026-11-01");
    expect(bill.source).toBe("plaid_liability");
    expect(bill.statementDate).toBe("2026-10-01");
  });

  it("for older months with known next_payment_due_date, derives statement from cycle transactions and preserves payment matching", async () => {
    const accountWithNovemberLiability: Account = {
      ...mockCreditAccount,
      id: "acc_oct_older_test",
      name: "Chase Sapphire",
      current_balance: 1000,
      next_payment_due_date: "2026-11-18",
      next_payment_amount: 1000.0,
      minimum_payment_amount: 35,
    };

    const cyclePurchase1: Transaction = {
      id: "tx_oct_cycle_1",
      account_id: "acc_oct_older_test",
      amount: 310.25,
      date: "2026-08-25",
      authorized_date: null,
      name: "Whole Foods",
      merchant_name: "Whole Foods",
      category: "Food and Drink",
      category_detailed: "FOOD_AND_DRINK_GROCERIES",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-08-25T00:00:00Z",
      updated_at: "2026-08-25T00:00:00Z",
    };

    const cyclePurchase2: Transaction = {
      id: "tx_oct_cycle_2",
      account_id: "acc_oct_older_test",
      amount: 165.25,
      date: "2026-09-18",
      authorized_date: null,
      name: "Airline",
      merchant_name: "Delta",
      category: "Travel",
      category_detailed: "TRAVEL_FLIGHTS",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-09-18T00:00:00Z",
      updated_at: "2026-09-18T00:00:00Z",
    };

    const octoberPaymentTx: Transaction = {
      id: "tx_oct_pmt",
      account_id: "acc_oct_older_test",
      amount: -475.5,
      date: "2026-10-18",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK YOU",
      merchant_name: "Chase",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-18T00:00:00Z",
      updated_at: "2026-10-18T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithNovemberLiability],
      getBills: async () => [],
      getTransactionsForAccount: async (accId) => {
        if (accId === "acc_oct_older_test") {
          return [cyclePurchase1, cyclePurchase2, octoberPaymentTx];
        }
        return [];
      },
    });

    const service = new BillsService(mockDb);
    // Viewed with current date in November (so October 2026 is an older month before 2026-11-18)
    const now = new Date("2026-11-15T12:00:00Z");
    const cal = await service.getBillsCalendar("user_123", "2026-10", now);

    expect(cal.bills.length).toBe(1);
    const bill = cal.bills[0];
    expect(bill.statementAmount).toBe(475.5); // 310.25 + 165.25 from (2026-08-18, 2026-09-18]
    expect(bill.isPaid).toBe(true);
    expect(bill.status).toBe("paid");
    expect(bill.paidDate).toBe("2026-10-18");
    expect(bill.paidTransactionIds).toEqual(["tx_oct_pmt"]);
    expect(bill.statementDate).toBe("2026-09-18");
    expect(bill.source).toBe("transaction_derived");
    expect(bill.dueDate).toBe("2026-10-18");
  });

  it("for older months when next_payment_due_date is null, falls back to building statement from the payment made", async () => {
    const accountWithoutLiabilityDate: Account = {
      ...mockCreditAccount,
      id: "acc_oct_no_due",
      name: "Chase Sapphire",
      current_balance: 1000,
      next_payment_due_date: null,
    };

    const octoberPaymentTx: Transaction = {
      id: "tx_oct_pmt_fallback",
      account_id: "acc_oct_no_due",
      amount: -475.5,
      date: "2026-10-18",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK YOU",
      merchant_name: "Chase",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-18T00:00:00Z",
      updated_at: "2026-10-18T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithoutLiabilityDate],
      getBills: async () => [],
      getTransactionsForAccount: async (accId) => {
        if (accId === "acc_oct_no_due") return [octoberPaymentTx];
        return [];
      },
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-15T12:00:00Z");
    const cal = await service.getBillsCalendar("user_123", "2026-10", now);

    expect(cal.bills.length).toBe(1);
    const bill = cal.bills[0];
    expect(bill.statementAmount).toBe(475.5);
    expect(bill.isPaid).toBe(true);
    expect(bill.paidDate).toBe("2026-10-18");
    expect(bill.paidTransactionIds).toEqual(["tx_oct_pmt_fallback"]);
    expect(bill.statementDate).toBe("2026-09-18");
    expect(bill.source).toBe("transaction_derived");
    expect(bill.dueDate).toBe("2026-10-18");
  });

  it("removes predicting future statement amounts and only has them once liability is reported", async () => {
    const accountWithCurrentLiabilityOnly: Account = {
      ...mockCreditAccount,
      id: "acc_no_future_liability",
      name: "Apple Card",
      current_balance: 600,
      next_payment_due_date: "2026-11-20", // Liability only for Nov 2026
      next_payment_amount: 600.0,
      minimum_payment_amount: 25,
    };

    const accountWithFutureReportedLiability: Account = {
      ...mockCreditAccount,
      id: "acc_with_future_liability",
      name: "Capital One Venture",
      current_balance: 850,
      next_payment_due_date: "2026-12-05", // Liability reported for Dec 2026!
      next_payment_amount: 850.0,
      minimum_payment_amount: 30,
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithCurrentLiabilityOnly, accountWithFutureReportedLiability],
      getBills: async () => [],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-15T12:00:00Z");

    // December 2026 (future month):
    // acc_no_future_liability has NO liability reported for Dec 2026 -> NOT predicted
    // acc_with_future_liability HAS liability reported for Dec 2026 -> plotted from reported liability
    const decCal = await service.getBillsCalendar("user_123", "2026-12", now);
    expect(decCal.bills.length).toBe(1);
    expect(decCal.bills[0].accountId).toBe("acc_with_future_liability");
    expect(decCal.bills[0].dueDate).toBe("2026-12-05");
    expect(decCal.bills[0].statementAmount).toBe(850);

    // January 2027 (beyond prediction horizon): NO bills predicted
    const janCal = await service.getBillsCalendar("user_123", "2027-01", now);
    expect(janCal.bills.length).toBe(0);
  });
});

describe("BillsService - Consolidated Billing Domain Model (Option 3)", () => {
  it("getBillingCycleItems returns unified items with statementDate, source, and isFinalized", async () => {
    const accountWithLiability: Account = {
      ...mockCreditAccount,
      id: "acc_opt3_liability",
      name: "Sapphire Preferred",
      current_balance: 1500,
      next_payment_due_date: "2026-11-20",
      next_payment_amount: 850.5,
      minimum_payment_amount: 35.0,
    };

    const mockDb = createMockDb({
      getAccounts: async () => [accountWithLiability],
      getBills: async () => [],
      getTransactionsForAccount: async () => [],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-15T12:00:00Z");

    const items = await service.getBillingCycleItems("user_123", "2026-11", now);
    expect(items.length).toBe(1);

    const item = items[0];
    expect(item.id).toBe("derived_acc_opt3_liability_2026-11-20");
    expect(item.dueDate).toBe("2026-11-20");
    expect(item.statementAmount).toBe(850.5);
    expect(item.minimumAmountDue).toBe(35.0);
    expect(item.source).toBe("plaid_liability");
    expect(item.statementDate).toBe("2026-10-20"); // 1 month prior to due date
    expect(item.isFinalized).toBe(true); // 2026-11-15 is after 2026-10-20
  });

  it("unifies older transaction-derived billing items with statement properties", async () => {
    const account: Account = {
      ...mockCreditAccount,
      id: "acc_opt3_tx_history",
      name: "Amex Platinum",
      current_balance: 500,
    };

    const paymentTx: Transaction = {
      id: "tx_opt3_payment",
      account_id: "acc_opt3_tx_history",
      amount: -320.0,
      date: "2026-09-15",
      authorized_date: null,
      name: "AUTOPAY PAYMENT",
      merchant_name: "American Express",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-09-15T00:00:00Z",
      updated_at: "2026-09-15T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [account],
      getBills: async () => [],
      getTransactionsForAccount: async () => [paymentTx],
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-15T12:00:00Z");

    const items = await service.getBillingCycleItems("user_123", "2026-09", now);
    expect(items.length).toBe(1);

    const item = items[0];
    expect(item.statementAmount).toBe(320.0);
    expect(item.dueDate).toBe("2026-09-15");
    expect(item.source).toBe("transaction_derived");
    expect(item.isFinalized).toBe(true);
    expect(item.statementDate).toBe("2026-08-15");
  });

  it("updateBillDueDate updates statement fields on the returned unified bill", async () => {
    const account: Account = {
      ...mockCreditAccount,
      id: "acc_opt3_override",
      name: "Capital One Venture",
      current_balance: 1000,
      next_payment_due_date: "2026-11-10",
      next_payment_amount: 450.0,
    };

    let storedBill: Bill | null = {
      id: "bill_opt3_saved",
      userId: "user_123",
      accountId: "acc_opt3_override",
      name: "Capital One Venture",
      statementAmount: 450.0,
      minimumAmountDue: 25.0,
      dueDate: "2026-11-10",
      dueDateOverride: null,
      isDueDateOverridden: false,
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const mockDb = createMockDb({
      getAccounts: async () => [account],
      getBills: async () => (storedBill ? [storedBill] : []),
      getBill: async () => storedBill,
      upsertBill: async (b) => {
        storedBill = {
          ...b,
          id: b.id || "bill_opt3_saved",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
        return storedBill;
      },
      updateBillDueDate: async (id, userId, override) => {
        storedBill = {
          ...storedBill!,
          dueDateOverride: override,
          isDueDateOverridden: Boolean(override),
        };
        return storedBill;
      },
    });

    const service = new BillsService(mockDb);
    const updated = await service.updateBillDueDate("bill_opt3_saved", "user_123", "2026-11-25");

    expect(updated.dueDate).toBe("2026-11-25");
    expect(updated.isDueDateOverridden).toBe(true);
    expect(updated.statementDate).toBe("2026-10-25");
    expect(updated.source).toBe("manual");
    expect(updated.isFinalized).toBe(true);

    expect(storedBill!.statementDate).toBe("2026-10-25");
    expect(storedBill!.source).toBe("manual");
  });
});

describe("BillsService - Persist Statement Data on Bills (Option 1)", () => {
  it("persists statement metadata directly onto bill row during carryover and override", async () => {
    const account: Account = {
      ...mockCreditAccount,
      id: "acc_opt1_persist",
      name: "Chase Sapphire",
      current_balance: 1200,
    };

    let savedBillPayload: UpsertBillInput | null = null;
    const previousBill: Bill = {
      id: "bill_prev_opt1",
      userId: "user_123",
      accountId: "acc_opt1_persist",
      name: "Chase Sapphire",
      statementAmount: 1200,
      minimumAmountDue: 40,
      dueDate: "2026-10-15",
      dueDateOverride: "2026-10-22",
      isDueDateOverridden: true,
      statementDate: "2026-09-22",
      source: "manual",
      isFinalized: true,
      isPaid: true,
      paidDate: "2026-10-20",
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [account],
      getBills: async () => [previousBill],
      upsertBill: async (b) => {
        savedBillPayload = b;
        return {
          ...b,
          id: b.id || "bill_new_opt1",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as Bill;
      },
    });

    const service = new BillsService(mockDb);
    const now = new Date("2026-11-10T12:00:00Z");

    const cal = await service.getBillsCalendar("user_123", "2026-11", now);
    expect(cal.bills.length).toBe(1);

    // Verify upsertBill was called with statementDate, source, and isFinalized directly
    expect(savedBillPayload).toBeTruthy();
    expect(savedBillPayload!.accountId).toBe("acc_opt1_persist");
    expect(savedBillPayload!.dueDateOverride).toBe("2026-11-22");
    expect(savedBillPayload!.statementDate).toBe("2026-10-22");
    expect(savedBillPayload!.source).toBe("manual");
    expect(savedBillPayload!.isFinalized).toBe(true);
  });

  it("updateBillDueDate persists statementDate, source, and isFinalized on bills table", async () => {
    let persistedBill: Bill = {
      id: "bill_opt1_due_update",
      userId: "user_123",
      accountId: "acc_opt1_test",
      name: "Amex Gold",
      statementAmount: 600,
      minimumAmountDue: 30,
      dueDate: "2026-11-15",
      dueDateOverride: null,
      isDueDateOverridden: false,
      isPaid: false,
      paidDate: null,
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    };

    const mockDb = createMockDb({
      getAccounts: async () => [],
      getBills: async () => [persistedBill],
      getBill: async () => persistedBill,
      updateBillDueDate: async (id, userId, override) => {
        persistedBill = {
          ...persistedBill,
          dueDateOverride: override,
          isDueDateOverridden: Boolean(override),
        };
        return persistedBill;
      },
      upsertBill: async (b) => {
        persistedBill = {
          ...persistedBill,
          ...b,
        } as Bill;
        return persistedBill;
      },
    });

    const service = new BillsService(mockDb);
    const updated = await service.updateBillDueDate("bill_opt1_due_update", "user_123", "2026-11-28");

    expect(updated.dueDate).toBe("2026-11-28");
    expect(updated.isDueDateOverridden).toBe(true);
    expect(updated.statementDate).toBe("2026-10-28");
    expect(updated.source).toBe("manual");

    expect(persistedBill.statementDate).toBe("2026-10-28");
    expect(persistedBill.source).toBe("manual");
  });
});

describe("BillsService - Past-Month Persistence & Skipping Re-derivation", () => {
  it("persists manually/transaction-derived bills for past months and skips re-deriving on subsequent loads", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_past_cc",
      name: "Chase Sapphire",
      current_balance: 900,
      next_payment_due_date: null,
    };

    const paymentTx: Transaction = {
      id: "tx_past_oct_pay",
      account_id: "acc_past_cc",
      amount: -325.4,
      date: "2026-10-16",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK YOU",
      merchant_name: "Chase",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-16T00:00:00Z",
      updated_at: "2026-10-16T00:00:00Z",
    };

    const persistedBills: Bill[] = [];
    const getTransactionsForAccountMock = vi.fn(async (accId: string) =>
      accId === "acc_past_cc" ? [paymentTx] : []
    );
    const getTransactionsMock = vi.fn(async ({ transactionIds }: { transactionIds?: string[] }) => ({
      transactions: transactionIds?.includes("tx_past_oct_pay") ? [paymentTx] : [],
      total: transactionIds?.includes("tx_past_oct_pay") ? 1 : 0,
    }));
    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => {
      const saved: Bill = {
        ...b,
        id: b.id || `persisted_bill_${persistedBills.length + 1}`,
        accountId: b.accountId ?? null,
        minimumAmountDue: b.minimumAmountDue ?? null,
        dueDateOverride: b.dueDateOverride ?? null,
        isDueDateOverridden: Boolean(b.dueDateOverride),
        isPaid: Boolean(b.isPaid),
        paidDate: b.paidDate ?? null,
        isPaidOverridden: Boolean(b.isPaidOverridden),
        paidTransactionIds: b.paidTransactionIds || [],
        autoPayEnabled: Boolean(b.autoPayEnabled),
        category: b.category ?? "Credit Cards",
        notes: b.notes ?? null,
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      };
      persistedBills.push(saved);
      return saved;
    });

    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount, mockCheckingAccount],
      getBills: async () => [...persistedBills],
      getTransactionsForAccount: getTransactionsForAccountMock,
      getTransactions: getTransactionsMock,
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const decNow = new Date("2026-12-01T12:00:00Z");

    // 1. First load of past month (2026-10): derives and persists bill
    const firstCal = await service.getBillsCalendar("user_123", "2026-10", decNow);
    expect(firstCal.bills.length).toBe(1);
    const firstBill = firstCal.bills[0];
    expect(firstBill.id).toBe("persisted_bill_1");
    expect(firstBill.id.startsWith("derived_")).toBe(false);
    expect(firstBill.statementAmount).toBe(325.4);
    expect(firstBill.dueDate).toBe("2026-10-16");
    expect(firstBill.statementDate).toBe("2026-09-16");
    expect(firstBill.source).toBe("transaction_derived");
    expect(firstBill.isFinalized).toBe(true);
    expect(firstBill.isPaid).toBe(true);
    expect(firstBill.isGuessedPaid).toBe(true);
    expect(firstBill.paidDate).toBe("2026-10-16");
    expect(firstBill.paidTransactionIds).toEqual(["tx_past_oct_pay"]);
    expect(firstBill.paidTransactions?.map((t) => t.id)).toEqual(["tx_past_oct_pay"]);
    expect(upsertBillMock).toHaveBeenCalledTimes(1);
    expect(upsertBillMock.mock.calls[0][0].isPaidOverridden).toBe(false);
    // Depository account should not be queried for past months
    expect(getTransactionsForAccountMock).toHaveBeenCalledTimes(1);
    expect(getTransactionsForAccountMock).toHaveBeenCalledWith("acc_past_cc", expect.any(Object));

    // 2. Second load after clearing screen cache: skips derivation and skips getTransactionsForAccount
    screenCache.clear();
    getTransactionsForAccountMock.mockClear();
    upsertBillMock.mockClear();

    const secondCal = await service.getBillsCalendar("user_123", "2026-10", decNow);
    expect(secondCal.bills.length).toBe(1);
    const secondBill = secondCal.bills[0];
    expect(secondBill.id).toBe("persisted_bill_1");
    expect(secondBill.statementAmount).toBe(325.4);
    expect(secondBill.dueDate).toBe("2026-10-16");
    expect(secondBill.isPaid).toBe(true);
    expect(secondBill.isGuessedPaid).toBe(true);
    expect(secondBill.paidTransactions?.map((t) => t.id)).toEqual(["tx_past_oct_pay"]);
    expect(getTransactionsForAccountMock).not.toHaveBeenCalled();
    expect(upsertBillMock).not.toHaveBeenCalled();
    expect(getTransactionsMock).toHaveBeenCalledTimes(1);
  });

  it("only derives for accounts without an existing persisted row in a past month", async () => {
    const accPersisted: Account = {
      ...mockCreditAccount,
      id: "acc_already_persisted",
      name: "Persisted Card",
    };
    const accUnpersisted: Account = {
      ...mockCreditAccount,
      id: "acc_needs_derive",
      name: "Needs Derive Card",
    };

    const existingOctBill: Bill = {
      id: "bill_existing_oct",
      userId: "user_123",
      accountId: "acc_already_persisted",
      name: "Persisted Card",
      statementAmount: 410,
      minimumAmountDue: 25,
      dueDate: "2026-10-10",
      dueDateOverride: null,
      statementDate: "2026-09-10",
      source: "transaction_derived",
      isFinalized: true,
      isPaid: true,
      paidDate: "2026-10-10",
      isPaidOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    };

    const newPayTx: Transaction = {
      id: "tx_new_derive_oct",
      account_id: "acc_needs_derive",
      amount: -200,
      date: "2026-10-22",
      authorized_date: null,
      name: "AUTOPAY PAYMENT",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-22T00:00:00Z",
      updated_at: "2026-10-22T00:00:00Z",
    };

    const getTransactionsForAccountMock = vi.fn(async (accId: string) =>
      accId === "acc_needs_derive" ? [newPayTx] : []
    );
    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => ({
      ...b,
      id: "persisted_needs_derive",
      accountId: b.accountId ?? null,
      minimumAmountDue: b.minimumAmountDue ?? null,
      dueDateOverride: b.dueDateOverride ?? null,
      isDueDateOverridden: Boolean(b.dueDateOverride),
      isPaid: Boolean(b.isPaid),
      paidDate: b.paidDate ?? null,
      isPaidOverridden: Boolean(b.isPaidOverridden),
      paidTransactionIds: b.paidTransactionIds || [],
      autoPayEnabled: Boolean(b.autoPayEnabled),
      category: b.category ?? "Credit Cards",
      notes: b.notes ?? null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
    }));

    const mockDb = createMockDb({
      getAccounts: async () => [accPersisted, accUnpersisted, mockCheckingAccount],
      getBills: async () => [existingOctBill],
      getTransactionsForAccount: getTransactionsForAccountMock,
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const cal = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-12-01T12:00:00Z"));

    expect(cal.bills.length).toBe(2);
    // Only the account without an existing persisted row should be queried and persisted
    expect(getTransactionsForAccountMock).toHaveBeenCalledTimes(1);
    expect(getTransactionsForAccountMock).toHaveBeenCalledWith("acc_needs_derive", expect.any(Object));
    expect(upsertBillMock).toHaveBeenCalledTimes(1);
    expect(upsertBillMock.mock.calls[0][0].accountId).toBe("acc_needs_derive");
  });

  it("supports overriding/resetting due dates and marking paid/unpaid on persisted past-month bills", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_past_overrides",
      name: "Amex Gold",
      current_balance: 500,
    };

    const paymentTx: Transaction = {
      id: "tx_amex_oct",
      account_id: "acc_past_overrides",
      amount: -250,
      date: "2026-10-12",
      authorized_date: null,
      name: "AMEX AUTOPAY PAYMENT",
      merchant_name: "American Express",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-12T00:00:00Z",
      updated_at: "2026-10-12T00:00:00Z",
    };

    const persistedBills: Bill[] = [];
    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount],
      getAccount: async (id) => (id === ccAccount.id ? ccAccount : null),
      getBills: async () => [...persistedBills],
      getBill: async (id) => persistedBills.find((b) => b.id === id) || null,
      getTransactionsForAccount: async (accId) => (accId === ccAccount.id ? [paymentTx] : []),
      getTransactions: async ({ transactionIds }) => ({
        transactions: transactionIds?.includes("tx_amex_oct") ? [paymentTx] : [],
        total: transactionIds?.includes("tx_amex_oct") ? 1 : 0,
      }),
      upsertBill: async (b) => {
        const idx = b.id ? persistedBills.findIndex((x) => x.id === b.id) : -1;
        const saved: Bill = {
          ...(idx >= 0 ? persistedBills[idx] : {}),
          ...b,
          id: b.id || `persisted_${persistedBills.length + 1}`,
          accountId: b.accountId ?? null,
          minimumAmountDue: b.minimumAmountDue ?? null,
          dueDateOverride: b.dueDateOverride ?? null,
          isDueDateOverridden: Boolean(b.dueDateOverride),
          isPaid: Boolean(b.isPaid),
          paidDate: b.paidDate ?? null,
          isPaidOverridden: Boolean(b.isPaidOverridden),
          paidTransactionIds: b.paidTransactionIds || [],
          autoPayEnabled: Boolean(b.autoPayEnabled),
          category: b.category ?? "Credit Cards",
          notes: b.notes ?? null,
          createdAt: idx >= 0 ? persistedBills[idx].createdAt : "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
        };
        if (idx >= 0) persistedBills[idx] = saved;
        else persistedBills.push(saved);
        return saved;
      },
      updateBillDueDate: async (id, _userId, dueDateOverride) => {
        const existing = persistedBills.find((b) => b.id === id)!;
        existing.dueDateOverride = dueDateOverride;
        existing.isDueDateOverridden = Boolean(dueDateOverride);
        return { ...existing };
      },
      markBillPaid: async (id, _userId, isPaid, paidDate, isPaidOverridden = true, paidTransactionIds = []) => {
        const existing = persistedBills.find((b) => b.id === id)!;
        existing.isPaid = isPaid;
        existing.paidDate = isPaid ? (paidDate || "2026-12-01") : null;
        existing.isPaidOverridden = isPaidOverridden;
        existing.paidTransactionIds = isPaid ? (paidTransactionIds || []) : [];
        return { ...existing };
      },
    });

    const service = new BillsService(mockDb);
    const decNow = new Date("2026-12-01T12:00:00Z");

    // 1. Derive and persist past month bill
    const initialCal = await service.getBillsCalendar("user_123", "2026-10", decNow);
    expect(initialCal.bills.length).toBe(1);
    const billId = initialCal.bills[0].id;
    expect(billId).toBe("persisted_1");
    expect(initialCal.bills[0].isPaid).toBe(true);
    expect(initialCal.bills[0].dueDate).toBe("2026-10-12");

    // 2. Override due date
    const overridden = await service.updateBillDueDate("user_123", billId, "2026-10-25");
    expect(overridden.dueDate).toBe("2026-10-25");
    expect(overridden.isDueDateOverridden).toBe(true);
    expect(overridden.isPaid).toBe(true);
    expect(overridden.paidTransactionIds).toEqual(["tx_amex_oct"]);

    screenCache.clear();
    const afterOverrideCal = await service.getBillsCalendar("user_123", "2026-10", decNow);
    expect(afterOverrideCal.bills[0].dueDate).toBe("2026-10-25");
    expect(afterOverrideCal.bills[0].isDueDateOverridden).toBe(true);
    expect(afterOverrideCal.bills[0].statementAmount).toBe(250);
    expect(afterOverrideCal.bills[0].isPaid).toBe(true);

    // 3. Reset due date override back to original derived date
    const resetDue = await service.updateBillDueDate("user_123", billId, null);
    expect(resetDue.dueDate).toBe("2026-10-12");
    expect(resetDue.isDueDateOverridden).toBe(false);

    // 4. Mark bill unpaid and verify it stays unpaid across reloads
    const unpaid = await service.markBillPaid("user_123", billId, false);
    expect(unpaid.isPaid).toBe(false);
    expect(unpaid.isPaidOverridden).toBe(true);
    expect(unpaid.paidTransactionIds).toEqual([]);

    screenCache.clear();
    const afterUnpaidCal = await service.getBillsCalendar("user_123", "2026-10", decNow);
    expect(afterUnpaidCal.bills[0].isPaid).toBe(false);
    expect(afterUnpaidCal.bills[0].isPaidOverridden).toBe(true);
    expect(afterUnpaidCal.bills[0].status).toBe("overdue");
    expect(afterUnpaidCal.bills[0].paidTransactions).toEqual([]);

    // 5. Mark bill paid again with linked transaction
    const rePaid = await service.markBillPaid("user_123", billId, true, "2026-10-14", true, ["tx_amex_oct"]);
    expect(rePaid.isPaid).toBe(true);
    expect(rePaid.isPaidOverridden).toBe(true);
    expect(rePaid.paidDate).toBe("2026-10-14");

    screenCache.clear();
    const afterRePaidCal = await service.getBillsCalendar("user_123", "2026-10", decNow);
    expect(afterRePaidCal.bills[0].isPaid).toBe(true);
    expect(afterRePaidCal.bills[0].isPaidOverridden).toBe(true);
    expect(afterRePaidCal.bills[0].isGuessedPaid).toBe(false);
    expect(afterRePaidCal.bills[0].paidDate).toBe("2026-10-14");
    expect(afterRePaidCal.bills[0].paidTransactions?.map((t) => t.id)).toEqual(["tx_amex_oct"]);
  });

  it("persists previous_override derived past-month bill once with enriched payment details", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_prev_override_past",
      name: "Sapphire",
      current_balance: 800,
    };

    const sepBill: Bill = {
      id: "bill_sep_override",
      userId: "user_123",
      accountId: "acc_prev_override_past",
      name: "Sapphire",
      statementAmount: 500,
      minimumAmountDue: 25,
      dueDate: "2026-09-18",
      dueDateOverride: "2026-09-24",
      isDueDateOverridden: true,
      isPaid: true,
      paidDate: "2026-09-22",
      isPaidOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-22T00:00:00Z",
    };

    const octPaymentTx: Transaction = {
      id: "tx_oct_override_pay",
      account_id: "acc_prev_override_past",
      amount: -310,
      date: "2026-10-24",
      authorized_date: null,
      name: "AUTOMATIC PAYMENT - THANK",
      merchant_name: "Chase",
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-24T00:00:00Z",
      updated_at: "2026-10-24T00:00:00Z",
    };

    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => ({
      ...b,
      id: "persisted_oct_from_override",
      accountId: b.accountId ?? null,
      minimumAmountDue: b.minimumAmountDue ?? null,
      dueDateOverride: b.dueDateOverride ?? null,
      isDueDateOverridden: Boolean(b.dueDateOverride),
      isPaid: Boolean(b.isPaid),
      paidDate: b.paidDate ?? null,
      isPaidOverridden: Boolean(b.isPaidOverridden),
      paidTransactionIds: b.paidTransactionIds || [],
      autoPayEnabled: Boolean(b.autoPayEnabled),
      category: b.category ?? "Credit Cards",
      notes: b.notes ?? null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
    }));

    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount],
      getBills: async () => [sepBill],
      getTransactionsForAccount: async () => [octPaymentTx],
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const cal = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-12-01T12:00:00Z"));

    expect(cal.bills.length).toBe(1);
    expect(upsertBillMock).toHaveBeenCalledTimes(1);
    const savedInput = upsertBillMock.mock.calls[0][0];
    expect(savedInput.dueDate).toBe("2026-10-18");
    expect(savedInput.dueDateOverride).toBe("2026-10-24");
    expect(savedInput.statementAmount).toBe(310);
    expect(savedInput.statementDate).toBe("2026-09-24");
    expect(savedInput.source).toBe("manual");
    expect(savedInput.isPaid).toBe(true);
    expect(savedInput.isPaidOverridden).toBe(false);
    expect(savedInput.paidTransactionIds).toEqual(["tx_oct_override_pay"]);
  });

  it("coalesces concurrent getBillsCalendar calls for the same month to avoid duplicate persistence", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_concurrent_past",
      name: "Concurrent Card",
    };
    const paymentTx: Transaction = {
      id: "tx_concurrent_oct",
      account_id: "acc_concurrent_past",
      amount: -120,
      date: "2026-10-10",
      authorized_date: null,
      name: "AUTOPAY PAYMENT",
      merchant_name: null,
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
      created_at: "2026-10-10T00:00:00Z",
      updated_at: "2026-10-10T00:00:00Z",
    };

    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => ({
      ...b,
      id: "persisted_concurrent",
      accountId: b.accountId ?? null,
      minimumAmountDue: b.minimumAmountDue ?? null,
      dueDateOverride: b.dueDateOverride ?? null,
      isDueDateOverridden: Boolean(b.dueDateOverride),
      isPaid: Boolean(b.isPaid),
      paidDate: b.paidDate ?? null,
      isPaidOverridden: Boolean(b.isPaidOverridden),
      paidTransactionIds: b.paidTransactionIds || [],
      autoPayEnabled: Boolean(b.autoPayEnabled),
      category: b.category ?? "Credit Cards",
      notes: b.notes ?? null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
    }));

    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount],
      getBills: async () => [],
      getTransactionsForAccount: async () => [paymentTx],
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const decNow = new Date("2026-12-01T12:00:00Z");

    const [calA, calB] = await Promise.all([
      service.getBillsCalendar("user_123", "2026-10", decNow),
      service.getBillsCalendar("user_123", "2026-10", decNow),
    ]);

    expect(upsertBillMock).toHaveBeenCalledTimes(1);
    expect(calA.bills[0].id).toBe("persisted_concurrent");
    expect(calB.bills[0].id).toBe("persisted_concurrent");
  });
});

describe("BillsService - Previous Bills Cycle Calculation & Persistence (RYO-168)", () => {
  const makeTx = (
    id: string,
    accountId: string,
    date: string,
    amount: number,
    name: string,
    overrides: Partial<Transaction> = {}
  ): Transaction => ({
    id,
    account_id: accountId,
    amount,
    date,
    authorized_date: null,
    name,
    merchant_name: null,
    category: "Food and Drink",
    category_detailed: null,
    pending: false,
    payment_channel: "in store",
    iso_currency_code: "USD",
    notes: null,
    created_at: `${date}T00:00:00Z`,
    updated_at: `${date}T00:00:00Z`,
    ...overrides,
  });

  it("extracts due day from next_payment_due_date, sums non-payment cycle transactions, and persists previous bills even when payment date differs", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_ryo168_cc",
      name: "Chase Sapphire",
      current_balance: 950,
      next_payment_due_date: "2026-12-20",
      next_payment_amount: 950,
      minimum_payment_amount: 35,
    };

    const transactions: Transaction[] = [
      // Boundary before cycle start (2026-08-20): excluded
      makeTx("tx_prev_cycle", ccAccount.id, "2026-08-20", 111.0, "Prior Cycle Coffee"),
      // Inside (2026-08-20, 2026-09-20] cycle for Oct 20 bill:
      makeTx("tx_c1", ccAccount.id, "2026-08-21", 200.0, "Grocery"),
      makeTx("tx_c2", ccAccount.id, "2026-09-10", 250.75, "Airline"),
      makeTx("tx_c_refund", ccAccount.id, "2026-09-15", -25.0, "Amazon Return", {
        merchant_name: "Amazon",
        category: "Shops",
        payment_channel: "online",
      }),
      makeTx("tx_c_prev_pmt", ccAccount.id, "2026-09-18", -180.0, "AUTOMATIC PAYMENT - THANK", {
        category: "LOAN_PAYMENTS",
        category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        payment_channel: "online",
      }),
      // After 2026-09-20 statement close: belongs to Nov 20 bill, excluded from Oct 20 bill
      makeTx("tx_next_c1", ccAccount.id, "2026-09-21", 88.0, "Next Cycle Spend"),
      // Payment made on Oct 14 (different day than 20th, different amount than cycle sum)
      makeTx("tx_oct_pay", ccAccount.id, "2026-10-14", -300.0, "AUTOMATIC PAYMENT - THANK", {
        category: "LOAN_PAYMENTS",
        category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        payment_channel: "online",
      }),
    ];

    const persistedBills: Bill[] = [];
    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => {
      const saved: Bill = {
        ...b,
        id: b.id || `persisted_${persistedBills.length + 1}`,
        accountId: b.accountId ?? null,
        minimumAmountDue: b.minimumAmountDue ?? null,
        dueDateOverride: b.dueDateOverride ?? null,
        isDueDateOverridden: Boolean(b.dueDateOverride),
        isPaid: Boolean(b.isPaid),
        paidDate: b.paidDate ?? null,
        isPaidOverridden: Boolean(b.isPaidOverridden),
        paidTransactionIds: b.paidTransactionIds || [],
        autoPayEnabled: Boolean(b.autoPayEnabled),
        category: b.category ?? "Credit Cards",
        notes: b.notes ?? null,
        createdAt: "2026-12-02T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
      };
      persistedBills.push(saved);
      return saved;
    });

    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount],
      getBills: async () => [...persistedBills],
      getTransactionsForAccount: async (accId) => (accId === ccAccount.id ? transactions : []),
      getTransactions: async ({ transactionIds }) => ({
        transactions: transactions.filter((t) => transactionIds?.includes(t.id)),
        total: 1,
      }),
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const cal = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-12-02T12:00:00Z"));

    expect(cal.bills.length).toBe(1);
    const octBill = cal.bills[0];
    expect(octBill.dueDate).toBe("2026-10-20"); // Extracted day 20 from 2026-12-20, not payment date 2026-10-14
    expect(octBill.statementDate).toBe("2026-09-20");
    expect(octBill.statementAmount).toBe(425.75); // 200 + 250.75 - 25.00
    expect(octBill.minimumAmountDue).toBe(25);
    expect(octBill.isFinalized).toBe(true);
    expect(octBill.source).toBe("transaction_derived");
    expect(octBill.isPaid).toBe(true);
    expect(octBill.paidDate).toBe("2026-10-14");
    expect(octBill.paidTransactionIds).toEqual(["tx_oct_pay"]);

    expect(upsertBillMock).toHaveBeenCalledTimes(1);
    expect(upsertBillMock.mock.calls[0][0].statementAmount).toBe(425.75);
    expect(upsertBillMock.mock.calls[0][0].dueDate).toBe("2026-10-20");
    expect(upsertBillMock.mock.calls[0][0].statementDate).toBe("2026-09-20");
    expect(upsertBillMock.mock.calls[0][0].isFinalized).toBe(true);
  });

  it("constructs and persists unpaid and $0 cycles for months before next_payment_due_date when no payment exists", async () => {
    const ccUnpaid: Account = {
      ...mockCreditAccount,
      id: "acc_ryo168_unpaid",
      name: "Unpaid Cycle Card",
      current_balance: 500,
      next_payment_due_date: "2026-12-15",
    };
    const ccZero: Account = {
      ...mockCreditAccount,
      id: "acc_ryo168_zero",
      name: "Zero Cycle Card",
      current_balance: 300,
      next_payment_due_date: "2026-12-10",
    };

    const unpaidCycleTx = makeTx("tx_unpaid_1", ccUnpaid.id, "2026-09-10", 210.0, "Hardware Store");
    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => ({
      ...b,
      id: `persisted_${b.accountId}`,
      accountId: b.accountId ?? null,
      minimumAmountDue: b.minimumAmountDue ?? null,
      dueDateOverride: b.dueDateOverride ?? null,
      isDueDateOverridden: Boolean(b.dueDateOverride),
      isPaid: Boolean(b.isPaid),
      paidDate: b.paidDate ?? null,
      isPaidOverridden: Boolean(b.isPaidOverridden),
      paidTransactionIds: b.paidTransactionIds || [],
      autoPayEnabled: Boolean(b.autoPayEnabled),
      category: b.category ?? "Credit Cards",
      notes: b.notes ?? null,
      createdAt: "2026-12-02T00:00:00Z",
      updatedAt: "2026-12-02T00:00:00Z",
    }));

    const mockDb = createMockDb({
      getAccounts: async () => [ccUnpaid, ccZero],
      getBills: async () => [],
      getTransactionsForAccount: async (accId) => (accId === ccUnpaid.id ? [unpaidCycleTx] : []),
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const cal = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-12-02T12:00:00Z"));

    expect(cal.bills.length).toBe(2);
    const zeroBill = cal.bills.find((b) => b.accountId === ccZero.id)!;
    const unpaidBill = cal.bills.find((b) => b.accountId === ccUnpaid.id)!;

    expect(zeroBill.dueDate).toBe("2026-10-10");
    expect(zeroBill.statementDate).toBe("2026-09-10");
    expect(zeroBill.statementAmount).toBe(0);
    expect(zeroBill.isPaid).toBe(true);
    expect(zeroBill.isGuessedPaid).toBe(true);

    expect(unpaidBill.dueDate).toBe("2026-10-15");
    expect(unpaidBill.statementDate).toBe("2026-09-15");
    expect(unpaidBill.statementAmount).toBe(210);
    expect(unpaidBill.isPaid).toBe(false);
    expect(unpaidBill.status).toBe("overdue");

    expect(upsertBillMock).toHaveBeenCalledTimes(2);
  });

  it("persists finalized current-month bill when targetMonth is before next_payment_due_date and updates payment if paid later", async () => {
    const ccAccount: Account = {
      ...mockCreditAccount,
      id: "acc_ryo168_jan_due",
      name: "Future Due Card",
      current_balance: 800,
      next_payment_due_date: "2027-01-15",
      next_payment_amount: 800,
    };

    const novCycleTx = makeTx("tx_nov_cycle", ccAccount.id, "2026-11-03", 340.5, "Dining");
    const lateDecSpend = makeTx("tx_dec_spend", ccAccount.id, "2026-12-05", 500.0, "Holiday Gift");
    const decPayment = makeTx("tx_dec_pay", ccAccount.id, "2026-12-14", -340.5, "AUTOPAY PAYMENT", {
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      payment_channel: "online",
    });

    let currentTxs: Transaction[] = [novCycleTx];
    const persistedBills: Bill[] = [];
    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => {
      const saved: Bill = {
        ...b,
        id: b.id || "persisted_dec_bill",
        accountId: b.accountId ?? null,
        minimumAmountDue: b.minimumAmountDue ?? null,
        dueDateOverride: b.dueDateOverride ?? null,
        isDueDateOverridden: Boolean(b.dueDateOverride),
        isPaid: Boolean(b.isPaid),
        paidDate: b.paidDate ?? null,
        isPaidOverridden: Boolean(b.isPaidOverridden),
        paidTransactionIds: b.paidTransactionIds || [],
        autoPayEnabled: Boolean(b.autoPayEnabled),
        category: b.category ?? "Credit Cards",
        notes: b.notes ?? null,
        createdAt: "2026-12-02T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
      };
      persistedBills.push(saved);
      return saved;
    });
    const markBillPaidMock = vi.fn(async (id, _userId, isPaid, paidDate, isPaidOverridden = true, paidTransactionIds = []) => {
      const existing = persistedBills.find((b) => b.id === id)!;
      existing.isPaid = isPaid;
      existing.paidDate = paidDate ?? null;
      existing.isPaidOverridden = isPaidOverridden;
      existing.paidTransactionIds = paidTransactionIds || [];
      return { ...existing };
    });

    const mockDb = createMockDb({
      getAccounts: async () => [ccAccount],
      getBills: async () => [...persistedBills],
      getTransactionsForAccount: async () => currentTxs,
      upsertBill: upsertBillMock,
      markBillPaid: markBillPaidMock,
    });

    const service = new BillsService(mockDb);

    // 1. On Dec 2, viewing 2026-12 (before 2027-01-15): constructs from (2026-10-15, 2026-11-15] and persists
    const cal1 = await service.getBillsCalendar("user_123", "2026-12", new Date("2026-12-02T12:00:00Z"));
    expect(cal1.bills.length).toBe(1);
    expect(cal1.bills[0].id).toBe("persisted_dec_bill");
    expect(cal1.bills[0].dueDate).toBe("2026-12-15");
    expect(cal1.bills[0].statementDate).toBe("2026-11-15");
    expect(cal1.bills[0].statementAmount).toBe(340.5);
    expect(cal1.bills[0].isFinalized).toBe(true);
    expect(cal1.bills[0].isPaid).toBe(false);
    expect(upsertBillMock).toHaveBeenCalledTimes(1);

    // 2. Later on Dec 16, new spending and a payment arrive; persisted statementAmount remains 340.50 and payment is matched
    screenCache.clear();
    upsertBillMock.mockClear();
    currentTxs = [novCycleTx, lateDecSpend, decPayment];

    const cal2 = await service.getBillsCalendar("user_123", "2026-12", new Date("2026-12-16T12:00:00Z"));
    expect(cal2.bills[0].statementAmount).toBe(340.5);
    expect(cal2.bills[0].isPaid).toBe(true);
    expect(cal2.bills[0].paidDate).toBe("2026-12-14");
    expect(cal2.bills[0].paidTransactionIds).toEqual(["tx_dec_pay"]);
    expect(upsertBillMock).not.toHaveBeenCalled();
    expect(markBillPaidMock).toHaveBeenCalledWith(
      "persisted_dec_bill",
      "user_123",
      true,
      "2026-12-14",
      false,
      ["tx_dec_pay"]
    );
  });

  it("queries full 2-month cycle history across 31-day months and preserves day-31 cycle boundaries", async () => {
    const ccDay1: Account = {
      ...mockCreditAccount,
      id: "acc_day1",
      name: "First Day Card",
      next_payment_due_date: "2026-12-01",
    };
    const ccDay31: Account = {
      ...mockCreditAccount,
      id: "acc_day31",
      name: "Month End Card",
      next_payment_due_date: "2026-12-31",
    };

    const julEarlyTx = makeTx("tx_jul_5", ccDay1.id, "2026-07-05", 125.0, "July Early Spend");
    const mar31Tx = makeTx("tx_mar_31", ccDay31.id, "2026-03-31", 75.0, "March 31 Spend");
    const apr15Tx = makeTx("tx_apr_15", ccDay31.id, "2026-04-15", 190.0, "April 15 Spend");

    const getTxsMock = vi.fn(async (accId: string, opts?: { startDate?: string; endDate?: string }) => {
      if (accId === ccDay1.id) {
        return [julEarlyTx].filter((t) => (!opts?.startDate || t.date >= opts.startDate) && (!opts?.endDate || t.date <= opts.endDate));
      }
      if (accId === ccDay31.id) {
        return [mar31Tx, apr15Tx];
      }
      return [];
    });

    const mockDb = createMockDb({
      getAccounts: async () => [ccDay1, ccDay31],
      getBills: async () => [],
      getTransactionsForAccount: getTxsMock,
    });

    const service = new BillsService(mockDb);

    // 1. September 2026 for day-1 card: cycle is (2026-07-01, 2026-08-01] across 31-day July & August (62 days)
    const sepCal = await service.getBillsCalendar("user_123", "2026-09", new Date("2026-12-02T12:00:00Z"));
    const sepDay1 = sepCal.bills.find((b) => b.accountId === ccDay1.id)!;
    expect(getTxsMock.mock.calls[0][1]?.startDate).toBe("2026-07-01");
    expect(sepDay1.statementAmount).toBe(125.0);

    // 2. May 2026 for day-31 card: statement closes 2026-04-30, cycle starts 2026-03-31 (exclusive),
    // so mar31Tx belongs to April's bill (closing 2026-03-31) and is excluded from May's bill
    screenCache.clear();
    const mayCal = await service.getBillsCalendar("user_123", "2026-05", new Date("2026-12-02T12:00:00Z"));
    const mayDay31 = mayCal.bills.find((b) => b.accountId === ccDay31.id)!;
    expect(mayDay31.dueDate).toBe("2026-05-31");
    expect(mayDay31.statementDate).toBe("2026-04-30");
    expect(mayDay31.statementAmount).toBe(190.0);
  });

  it("keeps loan installment/payment logic for months before next_payment_due_date and carries previous dueDateOverride with cycle sum", async () => {
    const loanAccount: Account = {
      ...mockLoanAccount,
      id: "acc_ryo168_loan",
      name: "Home Mortgage",
      type: "loan",
      subtype: "mortgage",
      current_balance: 320000,
      next_payment_due_date: "2026-12-01",
      next_payment_amount: 2150,
      minimum_payment_amount: 2150,
    };

    const ccOverrideAccount: Account = {
      ...mockCreditAccount,
      id: "acc_ryo168_override",
      name: "Overridden Card",
      current_balance: 900,
      next_payment_due_date: "2026-12-20",
    };

    const sepOverrideBill: Bill = {
      id: "bill_sep_manual",
      userId: "user_123",
      accountId: ccOverrideAccount.id,
      name: "Overridden Card",
      statementAmount: 400,
      minimumAmountDue: 25,
      dueDate: "2026-09-20",
      dueDateOverride: "2026-09-24",
      isDueDateOverridden: true,
      statementDate: "2026-08-24",
      source: "manual",
      isFinalized: true,
      isPaid: true,
      paidDate: "2026-09-22",
      isPaidOverridden: true,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-22T00:00:00Z",
    };

    // Early loan payment on Sep 29 for Oct 1 mortgage
    const earlyLoanPay = makeTx("tx_loan_sep29", loanAccount.id, "2026-09-29", -2150, "MORTGAGE PAYMENT", {
      category: "LOAN_PAYMENTS",
      category_detailed: "LOAN_PAYMENTS_MORTGAGE_PAYMENT",
      payment_channel: "online",
    });

    // Credit card cycle purchases up to Sep 24 (the overridden statement closing date for Oct 24 due)
    const ccCycleTx = makeTx("tx_cc_sep22", ccOverrideAccount.id, "2026-09-22", 285.5, "Utility Auto Charge");
    const ccAfterCloseTx = makeTx("tx_cc_sep26", ccOverrideAccount.id, "2026-09-26", 99.0, "Post Close Spend");

    const upsertBillMock = vi.fn(async (b: UpsertBillInput) => ({
      ...b,
      id: `persisted_${b.accountId}`,
      accountId: b.accountId ?? null,
      minimumAmountDue: b.minimumAmountDue ?? null,
      dueDateOverride: b.dueDateOverride ?? null,
      isDueDateOverridden: Boolean(b.dueDateOverride),
      isPaid: Boolean(b.isPaid),
      paidDate: b.paidDate ?? null,
      isPaidOverridden: Boolean(b.isPaidOverridden),
      paidTransactionIds: b.paidTransactionIds || [],
      autoPayEnabled: Boolean(b.autoPayEnabled),
      category: b.category ?? "Credit Cards",
      notes: b.notes ?? null,
      createdAt: "2026-12-02T00:00:00Z",
      updatedAt: "2026-12-02T00:00:00Z",
    }));

    const mockDb = createMockDb({
      getAccounts: async () => [loanAccount, ccOverrideAccount],
      getBills: async () => [sepOverrideBill],
      getTransactionsForAccount: async (accId) => {
        if (accId === loanAccount.id) return [earlyLoanPay];
        if (accId === ccOverrideAccount.id) return [ccCycleTx, ccAfterCloseTx];
        return [];
      },
      upsertBill: upsertBillMock,
    });

    const service = new BillsService(mockDb);
    const cal = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-12-02T12:00:00Z"));

    expect(cal.bills.length).toBe(2);
    const octLoan = cal.bills.find((b) => b.accountId === loanAccount.id)!;
    const octCc = cal.bills.find((b) => b.accountId === ccOverrideAccount.id)!;

    expect(octLoan.dueDate).toBe("2026-10-01");
    expect(octLoan.statementAmount).toBe(2150);
    expect(octLoan.isPaid).toBe(true);
    expect(octLoan.paidDate).toBe("2026-09-29");

    expect(octCc.dueDate).toBe("2026-10-24");
    expect(octCc.isDueDateOverridden).toBe(true);
    expect(octCc.statementDate).toBe("2026-09-24");
    expect(octCc.statementAmount).toBe(285.5); // (2026-08-24, 2026-09-24], excludes 2026-09-26
    expect(octCc.source).toBe("manual");
    expect(upsertBillMock).toHaveBeenCalledTimes(2);
  });

  it("does not re-evaluate persisted past-month bills and preserves saved paid state", async () => {
    const pastUnpaidBill: Bill = {
      id: "bill_past_unpaid_legacy",
      userId: "user_123",
      accountId: mockCreditAccount.id,
      name: "Chase Sapphire",
      statementAmount: 0,
      minimumAmountDue: 0,
      dueDate: "2026-10-18",
      dueDateOverride: null,
      statementDate: "2026-09-18",
      source: "plaid_liability",
      isFinalized: true,
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    };

    const markBillPaidMock = vi.fn();
    const mockDb = createMockDb({
      getAccounts: async () => [mockCreditAccount],
      getBills: async () => [pastUnpaidBill],
      markBillPaid: markBillPaidMock,
    });

    const service = new BillsService(mockDb);
    const cal = await service.getBillsCalendar("user_123", "2026-10", new Date("2026-12-19T12:00:00Z"));

    expect(cal.bills[0].isPaid).toBe(false);
    expect(cal.bills[0].status).toBe("overdue");
    expect(markBillPaidMock).not.toHaveBeenCalled();
  });

  it("saves bill row as paid when <= $0 balance arrives in current month and reverts if balance increases, while respecting overrides", async () => {
    let storedBill: Bill = {
      id: "bill_dec_liability",
      userId: "user_123",
      accountId: mockCreditAccount.id,
      name: "Chase Sapphire",
      statementAmount: 150,
      minimumAmountDue: 25,
      dueDate: "2026-12-18",
      dueDateOverride: null,
      statementDate: "2026-11-18",
      source: "plaid_liability",
      isFinalized: true,
      isPaid: false,
      paidDate: null,
      isPaidOverridden: false,
      isDueDateOverridden: false,
      paidTransactionIds: [],
      autoPayEnabled: false,
      category: "Credit Cards",
      notes: null,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
    };

    let nextPaymentAmount = 0;
    const markBillPaidMock = vi.fn(async (id, userId, isPaid, paidDate, isPaidOverridden = true, paidTransactionIds = []) => {
      storedBill = {
        ...storedBill,
        id,
        userId,
        isPaid,
        paidDate: isPaid ? (paidDate ?? null) : null,
        isPaidOverridden,
        paidTransactionIds: isPaid ? (paidTransactionIds || []) : [],
      };
      return storedBill;
    });

    const mockDb = createMockDb({
      getAccounts: async () => [{ ...mockCreditAccount, next_payment_due_date: "2026-12-18", next_payment_amount: nextPaymentAmount }],
      getBills: async () => [storedBill],
      markBillPaid: markBillPaidMock,
    });

    const service = new BillsService(mockDb);

    // 1. Liability arrives with $0 balance -> persists isPaid=true, isPaidOverridden=false
    const zeroCal = await service.getBillsCalendar("user_123", "2026-12", new Date("2026-12-10T12:00:00Z"));
    expect(zeroCal.bills[0].isPaid).toBe(true);
    expect(zeroCal.bills[0].status).toBe("paid");
    expect(zeroCal.bills[0].paidDate).toBe("2026-12-18");
    expect(markBillPaidMock).toHaveBeenCalledWith("bill_dec_liability", "user_123", true, "2026-12-18", false, []);
    expect(storedBill.isPaid).toBe(true);
    expect(storedBill.isPaidOverridden).toBe(false);

    // 2. Later in January (2026-12 is now a past month), bill stays paid without re-deriving
    screenCache.clear();
    markBillPaidMock.mockClear();
    storedBill.statementAmount = 0;
    const janCal = await service.getBillsCalendar("user_123", "2026-12", new Date("2027-01-05T12:00:00Z"));
    expect(janCal.bills[0].isPaid).toBe(true);
    expect(janCal.bills[0].status).toBe("paid");
    expect(markBillPaidMock).not.toHaveBeenCalled();

    // 3. If liability increases > $0 while still in current month, reverts auto-zero paid
    screenCache.clear();
    nextPaymentAmount = 320;
    const updatedCal = await service.getBillsCalendar("user_123", "2026-12", new Date("2026-12-12T12:00:00Z"));
    expect(updatedCal.bills[0].statementAmount).toBe(320);
    expect(updatedCal.bills[0].isPaid).toBe(false);
    expect(markBillPaidMock).toHaveBeenCalledWith("bill_dec_liability", "user_123", false, undefined, false, []);

    // 4. If user explicitly marks bill unpaid (isPaidOverridden=true), $0 balance stays unpaid
    screenCache.clear();
    markBillPaidMock.mockClear();
    nextPaymentAmount = 0;
    storedBill = { ...storedBill, statementAmount: 0, isPaid: false, isPaidOverridden: true, paidDate: null };
    const overriddenCal = await service.getBillsCalendar("user_123", "2026-12", new Date("2026-12-12T12:00:00Z"));
    expect(overriddenCal.bills[0].isPaid).toBe(false);
    expect(markBillPaidMock).not.toHaveBeenCalled();
  });

  it("auto-marks <= $0 balance bills as paid in upsertBill unless isPaidOverridden is true", async () => {
    const upserted: UpsertBillInput[] = [];
    const mockDb = createMockDb({
      upsertBill: async (b) => {
        upserted.push(b);
        return {
          ...b,
          id: "upserted_bill_1",
          accountId: b.accountId ?? null,
          minimumAmountDue: b.minimumAmountDue ?? null,
          dueDateOverride: b.dueDateOverride ?? null,
          isDueDateOverridden: Boolean(b.dueDateOverride),
          isPaid: Boolean(b.isPaid),
          paidDate: b.paidDate ?? null,
          isPaidOverridden: Boolean(b.isPaidOverridden),
          paidTransactionIds: b.paidTransactionIds || [],
          autoPayEnabled: Boolean(b.autoPayEnabled),
          category: b.category ?? "Other",
          notes: b.notes ?? null,
          createdAt: "2026-12-21T00:00:00Z",
          updatedAt: "2026-12-21T00:00:00Z",
        };
      },
    });

    const service = new BillsService(mockDb);

    // Without override: <= $0 automatically saves as paid
    const autoZero = await service.upsertBill("user_123", {
      name: "Zero Statement",
      statementAmount: 0,
      dueDate: "2026-12-15",
      isPaid: false,
      isPaidOverridden: false,
    });
    expect(autoZero.isPaid).toBe(true);
    expect(autoZero.paidDate).toBe("2026-12-15");
    expect(autoZero.isPaidOverridden).toBe(false);
    expect(upserted[0].isPaid).toBe(true);

    // With explicit override (isPaidOverridden=true): stays unpaid
    const overriddenUnpaid = await service.upsertBill("user_123", {
      name: "Overridden Zero Statement",
      statementAmount: -15,
      dueDate: "2026-12-15",
      isPaid: false,
      isPaidOverridden: true,
    });
    expect(overriddenUnpaid.isPaid).toBe(false);
    expect(overriddenUnpaid.isPaidOverridden).toBe(true);
    expect(upserted[1].isPaid).toBe(false);
  });

  it("marks derived bill with <= $0 balance as paid when overriding due date", async () => {
    let savedInput: any = null;
    const zeroAccount: Account = {
      ...mockCreditAccount,
      id: "acc_zero_override",
      current_balance: 0,
      next_payment_amount: 0,
    };

    const mockDb = createMockDb({
      getAccount: async (id) => (id === zeroAccount.id ? zeroAccount : null),
      upsertBill: async (b) => {
        savedInput = b;
        return {
          ...b,
          id: "persisted_zero_override",
          accountId: b.accountId ?? null,
          minimumAmountDue: b.minimumAmountDue ?? null,
          dueDateOverride: b.dueDateOverride ?? null,
          isDueDateOverridden: Boolean(b.dueDateOverride),
          isPaid: Boolean(b.isPaid),
          paidDate: b.paidDate ?? null,
          isPaidOverridden: Boolean(b.isPaidOverridden),
          paidTransactionIds: b.paidTransactionIds || [],
          autoPayEnabled: Boolean(b.autoPayEnabled),
          category: b.category ?? "Credit Cards",
          notes: b.notes ?? null,
          createdAt: "2026-12-19T00:00:00Z",
          updatedAt: "2026-12-19T00:00:00Z",
        };
      },
    });

    const service = new BillsService(mockDb);
    const updated = await service.updateBillDueDate("user_123", "derived_acc_zero_override_2026-11-18", "2026-11-20");

    expect(updated.isPaid).toBe(true);
    expect(updated.paidDate).toBe("2026-11-20");
    expect(updated.isPaidOverridden).toBe(false);
    expect(savedInput?.isPaid).toBe(true);
    expect(savedInput?.isPaidOverridden).toBe(false);
  });
});
