import { describe, it, expect } from "vitest";
import { extractNormalizedLiabilities } from "./plaid";

describe("extractNormalizedLiabilities", () => {
  it("returns empty map when liabilities object is null or undefined", () => {
    expect(extractNormalizedLiabilities(null).size).toBe(0);
    expect(extractNormalizedLiabilities(undefined).size).toBe(0);
    expect(extractNormalizedLiabilities({}).size).toBe(0);
  });

  it("normalizes credit card liabilities", () => {
    const raw = {
      credit: [
        {
          account_id: "acc_cc_1",
          next_payment_due_date: "2026-11-20",
          last_statement_balance: 1540.25,
          minimum_payment_amount: 35.0,
          last_statement_issue_date: "2026-10-25",
          is_overdue: false,
          last_payment_date: "2026-10-18",
          last_payment_amount: 200.0,
        },
      ],
    };

    const map = extractNormalizedLiabilities(raw);
    expect(map.size).toBe(1);
    const item = map.get("acc_cc_1");
    expect(item).toBeDefined();
    expect(item!.accountId).toBe("acc_cc_1");
    expect(item!.nextPaymentDueDate).toBe("2026-11-20");
    expect(item!.nextPaymentAmount).toBe(1540.25);
    expect(item!.lastStatementBalance).toBe(1540.25);
    expect(item!.minimumPaymentAmount).toBe(35.0);
    expect(item!.lastStatementIssueDate).toBe("2026-10-25");
    expect(item!.isOverdue).toBe(false);
    expect(item!.lastPaymentDate).toBe("2026-10-18");
    expect(item!.lastPaymentAmount).toBe(200.0);
  });

  it("normalizes mortgage liabilities", () => {
    const raw = {
      mortgage: [
        {
          account_id: "acc_mortgage_1",
          next_payment_due_date: "2026-12-01",
          next_monthly_payment: 2450.0,
          past_due_amount: 0,
          last_payment_date: "2026-11-01",
          last_payment_amount: 2450.0,
        },
      ],
    };

    const map = extractNormalizedLiabilities(raw);
    const item = map.get("acc_mortgage_1");
    expect(item).toBeDefined();
    expect(item!.nextPaymentDueDate).toBe("2026-12-01");
    expect(item!.nextPaymentAmount).toBe(2450.0);
    expect(item!.minimumPaymentAmount).toBe(2450.0);
    expect(item!.lastPaymentDate).toBe("2026-11-01");
    expect(item!.lastPaymentAmount).toBe(2450.0);
    expect(item!.isOverdue).toBe(false);
  });

  it("normalizes student loan liabilities", () => {
    const raw = {
      student: [
        {
          account_id: "acc_student_1",
          next_payment_due_date: "2026-11-08",
          minimum_payment_amount: 185.0,
          last_statement_balance: 185.0,
          last_statement_issue_date: "2026-10-10",
          is_overdue: true,
        },
      ],
    };

    const map = extractNormalizedLiabilities(raw);
    const item = map.get("acc_student_1");
    expect(item).toBeDefined();
    expect(item!.nextPaymentDueDate).toBe("2026-11-08");
    expect(item!.nextPaymentAmount).toBe(185.0);
    expect(item!.minimumPaymentAmount).toBe(185.0);
    expect(item!.isOverdue).toBe(true);
  });

  it("does not treat student loan last_statement_balance as minimumPaymentAmount when minimum_payment_amount is null", () => {
    const raw = {
      student: [
        {
          account_id: "acc_student_no_min",
          next_payment_due_date: "2026-11-08",
          minimum_payment_amount: null,
          last_statement_balance: 35000.0,
          last_statement_issue_date: "2026-10-10",
          is_overdue: false,
        },
      ],
    };

    const map = extractNormalizedLiabilities(raw);
    const item = map.get("acc_student_no_min");
    expect(item).toBeDefined();
    expect(item!.minimumPaymentAmount).toBeNull();
    expect(item!.nextPaymentAmount).toBeNull();
    expect(item!.lastStatementBalance).toBe(35000.0);
  });

  it("normalizes installment loans and line of credit liabilities", () => {
    const raw = {
      loan: [
        {
          account_id: "acc_loan_1",
          next_payment_due_date: "2026-11-12",
          next_payment_amount: 450.0,
        },
      ],
      line_of_credit: [
        {
          account_id: "acc_loc_1",
          next_payment_due_date: "2026-11-15",
          minimum_payment_amount: 50.0,
          last_statement_balance: 1200.0,
        },
      ],
    };

    const map = extractNormalizedLiabilities(raw);
    expect(map.size).toBe(2);
    expect(map.get("acc_loan_1")?.nextPaymentAmount).toBe(450.0);
    expect(map.get("acc_loan_1")?.minimumPaymentAmount).toBe(450.0);
    expect(map.get("acc_loan_1")?.nextPaymentDueDate).toBe("2026-11-12");
    expect(map.get("acc_loc_1")?.nextPaymentAmount).toBe(1200.0);
    expect(map.get("acc_loc_1")?.minimumPaymentAmount).toBe(50.0);
    expect(map.get("acc_loc_1")?.nextPaymentDueDate).toBe("2026-11-15");
  });
});
