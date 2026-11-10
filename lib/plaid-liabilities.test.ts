import test from "node:test";
import assert from "node:assert/strict";
import { extractNormalizedLiabilities } from "./plaid";

test("extractNormalizedLiabilities", async (t) => {
  await t.test("returns empty map when liabilities object is null or undefined", () => {
    assert.equal(extractNormalizedLiabilities(null).size, 0);
    assert.equal(extractNormalizedLiabilities(undefined).size, 0);
    assert.equal(extractNormalizedLiabilities({}).size, 0);
  });

  await t.test("normalizes credit card liabilities", () => {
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
    assert.equal(map.size, 1);
    const item = map.get("acc_cc_1");
    assert.ok(item);
    assert.equal(item.accountId, "acc_cc_1");
    assert.equal(item.nextPaymentDueDate, "2026-11-20");
    assert.equal(item.lastStatementBalance, 1540.25);
    assert.equal(item.minimumPaymentAmount, 35.0);
    assert.equal(item.lastStatementIssueDate, "2026-10-25");
    assert.equal(item.isOverdue, false);
    assert.equal(item.lastPaymentDate, "2026-10-18");
    assert.equal(item.lastPaymentAmount, 200.0);
  });

  await t.test("normalizes mortgage liabilities", () => {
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
    assert.ok(item);
    assert.equal(item.nextPaymentDueDate, "2026-12-01");
    assert.equal(item.minimumPaymentAmount, 2450.0);
    assert.equal(item.isOverdue, false);
  });

  await t.test("normalizes student loan liabilities", () => {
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
    assert.ok(item);
    assert.equal(item.nextPaymentDueDate, "2026-11-08");
    assert.equal(item.minimumPaymentAmount, 185.0);
    assert.equal(item.isOverdue, true);
  });

  await t.test("normalizes installment loans and line of credit liabilities", () => {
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
    assert.equal(map.size, 2);
    assert.equal(map.get("acc_loan_1")?.minimumPaymentAmount, 450.0);
    assert.equal(map.get("acc_loan_1")?.nextPaymentDueDate, "2026-11-12");
    assert.equal(map.get("acc_loc_1")?.minimumPaymentAmount, 50.0);
    assert.equal(map.get("acc_loc_1")?.nextPaymentDueDate, "2026-11-15");
  });
});
