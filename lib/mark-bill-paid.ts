import { Transaction } from "@/lib/db/types";
import { EnrichedBillItem } from "@/services/bills.service";

/**
 * Determines whether a transaction looks like a payment matching the bill.
 */
export function isSuggestedPaymentTransaction(
  tx: Pick<Transaction, "name" | "amount">,
  bill: Pick<EnrichedBillItem, "statementAmount" | "minimumAmountDue">
): boolean {
  const nameLower = (tx.name || "").toLowerCase();
  const isPaymentKeyword =
    nameLower.includes("payment") ||
    nameLower.includes("autopay") ||
    nameLower.includes("thank you") ||
    nameLower.includes("epay");
  const isMatchingAmount =
    Math.abs(Math.abs(tx.amount) - bill.statementAmount) < 0.05 ||
    (Boolean(bill.minimumAmountDue) &&
      Math.abs(Math.abs(tx.amount) - (bill.minimumAmountDue ?? 0)) < 0.05);
  return isPaymentKeyword || (tx.amount < 0 && isMatchingAmount);
}

/**
 * Returns the first suggested payment transaction from a list, or null.
 */
export function getSuggestedTransaction(
  transactions: Transaction[],
  bill: Pick<EnrichedBillItem, "statementAmount" | "minimumAmountDue">
): Transaction | null {
  return transactions.find((tx) => isSuggestedPaymentTransaction(tx, bill)) ?? null;
}

/**
 * Computes the default paid date after a transaction selection change,
 * preserving any manual date edit made by the user.
 */
export function computePaidDateForTransactionSelection(params: {
  nextSelectedIds: string[];
  toggledTxId?: string;
  wasSelected?: boolean;
  transactions: Pick<Transaction, "id" | "date">[];
  fallbackPaidDate: string;
  currentPaidDate: string;
  hasManuallyEditedDate: boolean;
}): string {
  const {
    nextSelectedIds,
    toggledTxId,
    wasSelected,
    transactions,
    fallbackPaidDate,
    currentPaidDate,
    hasManuallyEditedDate,
  } = params;

  if (toggledTxId && !wasSelected) {
    const newlySelectedTx = transactions.find((t) => t.id === toggledTxId);
    if (newlySelectedTx?.date) {
      return newlySelectedTx.date.slice(0, 10);
    }
  }

  if (hasManuallyEditedDate) {
    return currentPaidDate;
  }

  if (nextSelectedIds.length === 0) {
    return fallbackPaidDate;
  }

  const remainingId = nextSelectedIds[nextSelectedIds.length - 1];
  const remainingTx = transactions.find((t) => t.id === remainingId);
  return remainingTx?.date ? remainingTx.date.slice(0, 10) : fallbackPaidDate;
}
