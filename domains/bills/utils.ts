/**
 * Computes a fallback past-due date (30 days after statement date) when no explicit due date is provided.
 */
export function getBillPastDueDate(statementDateStr: string): string {
  const d = new Date(`${statementDateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 30);
  return d.toISOString().slice(0, 10);
}

/**
 * Determines whether a bill represents an installment loan or mortgage, as opposed to a revolving credit card.
 */
export function isLoanBill(
  bill?: { category?: string | null; name?: string | null } | null,
  account?: { type?: string | null; subtype?: string | null } | null
): boolean {
  if (!bill && !account) return false;
  const accType = (account?.type || "").toLowerCase();
  const billCategory = (bill?.category || "").toLowerCase();
  if (accType === "credit" || billCategory === "credit cards") return false;
  if (accType === "loan" || billCategory === "loans & mortgages") return true;

  const nameLower = `${bill?.name || ""} ${account?.subtype || ""}`.toLowerCase();
  return (
    nameLower.includes("mortgage") ||
    nameLower.includes("loan") ||
    nameLower.includes("nelnet") ||
    nameLower.includes("student") ||
    nameLower.includes("auto loan") ||
    nameLower.includes("car payment")
  );
}
