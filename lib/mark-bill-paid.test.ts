import { describe, it, expect } from "vitest";
import {
  isSuggestedPaymentTransaction,
  getSuggestedTransaction,
  computePaidDateForTransactionSelection,
} from "./mark-bill-paid";
import { Transaction } from "@/lib/db/types";

function createMockTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx_1",
    account_id: "acc_1",
    amount: -500,
    date: "2026-11-25",
    authorized_date: null,
    name: "Payment Thank You",
    merchant_name: null,
    category: "LOAN_PAYMENTS",
    category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
    pending: false,
    payment_channel: "online",
    iso_currency_code: "USD",
    notes: null,
    created_at: "2026-11-25T00:00:00Z",
    updated_at: "2026-11-25T00:00:00Z",
    ...overrides,
  };
}

describe("mark-bill-paid helpers", () => {
  describe("isSuggestedPaymentTransaction & getSuggestedTransaction", () => {
    it("matches transactions with payment keywords or matching negative amount", () => {
      const bill = { statementAmount: 500, minimumAmountDue: 35 };

      expect(
        isSuggestedPaymentTransaction(createMockTx({ name: "AUTOPAY", amount: -100 }), bill)
      ).toBe(true);
      expect(
        isSuggestedPaymentTransaction(createMockTx({ name: "ACH CREDIT", amount: -500 }), bill)
      ).toBe(true);
      expect(
        isSuggestedPaymentTransaction(createMockTx({ name: "ACH CREDIT", amount: -35 }), bill)
      ).toBe(true);
      expect(
        isSuggestedPaymentTransaction(createMockTx({ name: "COFFEE SHOP", amount: 500 }), bill)
      ).toBe(false);
    });

    it("returns first suggested transaction from list", () => {
      const bill = { statementAmount: 500, minimumAmountDue: 35 };
      const coffee = createMockTx({ id: "tx_coffee", name: "COFFEE SHOP", amount: 12.5, date: "2026-11-26" });
      const payment = createMockTx({ id: "tx_pay", name: "ONLINE PAYMENT", amount: -500, date: "2026-11-24" });

      expect(getSuggestedTransaction([coffee, payment], bill)?.id).toBe("tx_pay");
      expect(getSuggestedTransaction([coffee], bill)).toBeNull();
    });
  });

  describe("computePaidDateForTransactionSelection", () => {
    const transactions = [
      createMockTx({ id: "tx_a", date: "2026-11-20" }),
      createMockTx({ id: "tx_b", date: "2026-11-28" }),
    ];

    it("defaults paidDate to the newly selected transaction's date", () => {
      const result = computePaidDateForTransactionSelection({
        nextSelectedIds: ["tx_a"],
        toggledTxId: "tx_a",
        wasSelected: false,
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-12-02",
        hasManuallyEditedDate: false,
      });
      expect(result).toBe("2026-11-20");
    });

    it("updates paidDate when selecting an additional transaction", () => {
      const result = computePaidDateForTransactionSelection({
        nextSelectedIds: ["tx_a", "tx_b"],
        toggledTxId: "tx_b",
        wasSelected: false,
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-11-20",
        hasManuallyEditedDate: false,
      });
      expect(result).toBe("2026-11-28");
    });

    it("falls back to remaining selected transaction date when one is deselected", () => {
      const result = computePaidDateForTransactionSelection({
        nextSelectedIds: ["tx_a"],
        toggledTxId: "tx_b",
        wasSelected: true,
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-11-28",
        hasManuallyEditedDate: false,
      });
      expect(result).toBe("2026-11-20");
    });

    it("reverts to fallbackPaidDate when all transactions are deselected", () => {
      const result = computePaidDateForTransactionSelection({
        nextSelectedIds: [],
        toggledTxId: "tx_a",
        wasSelected: true,
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-11-20",
        hasManuallyEditedDate: false,
      });
      expect(result).toBe("2026-12-02");
    });

    it("changes paidDate when selecting a new transaction even after a manual date edit, while preserving manual edits on deselect/clear", () => {
      const whenSelected = computePaidDateForTransactionSelection({
        nextSelectedIds: ["tx_a"],
        toggledTxId: "tx_a",
        wasSelected: false,
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-11-22",
        hasManuallyEditedDate: true,
      });
      expect(whenSelected).toBe("2026-11-20");

      const whenDeselected = computePaidDateForTransactionSelection({
        nextSelectedIds: [],
        toggledTxId: "tx_a",
        wasSelected: true,
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-11-22",
        hasManuallyEditedDate: true,
      });
      expect(whenDeselected).toBe("2026-11-22");

      const whenCleared = computePaidDateForTransactionSelection({
        nextSelectedIds: [],
        transactions,
        fallbackPaidDate: "2026-12-02",
        currentPaidDate: "2026-11-22",
        hasManuallyEditedDate: true,
      });
      expect(whenCleared).toBe("2026-11-22");
    });
  });
});
