import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
} from "@/lib/db";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";
import type { BillRepositoryPort } from "../ports/BillRepositoryPort";
import { PrismaBillAdapter } from "../adapters/PrismaBillAdapter";
import { isCreditCardOrLoanPayment } from "@/lib/cashflow";
import { getBillPastDueDate, isLoanBill } from "../utils";
import { screenCache } from "@/lib/cache/screen-cache";
import { ValidationError, NotFoundError } from "@/lib/errors";

export type BillStatus = "upcoming" | "due_soon" | "due_today" | "overdue" | "paid";

export interface EnrichedBillItem extends Bill {
  status: BillStatus;
  account?: {
    id: string;
    name: string;
    official_name?: string | null;
    mask?: string | null;
    type: string;
    subtype?: string | null;
    colorGradient?: string | null;
  } | null;
  daysRemaining: number;
  isGuessedPaid?: boolean;
  paidTransactions?: Transaction[];
}

export type BillingCycleItem = EnrichedBillItem;

export interface BillsCalendarSummary {
  totalStatementDue: number;
  totalMinimumDue: number;
  totalPaidThisMonth: number;
  upcomingCount: number;
  dueSoonCount: number;
  overdueCount: number;
  paidCount: number;
  nextBillDue: EnrichedBillItem | null;
}

export interface BillsCalendarData {
  month: string; // "YYYY-MM"
  bills: EnrichedBillItem[];
  summary: BillsCalendarSummary;
  notificationSettings: BillNotificationSettings;
}

/**
 * Extracts the day of the month (1-31) from a YYYY-MM-DD date string.
 */
function extractDayOfMonth(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return null;
  const day = parseInt(parts[2], 10);
  if (isNaN(day) || day < 1 || day > 31) return null;
  return day;
}

/**
 * Shifts a YYYY-MM month string by the given number of months.
 */
function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yearStr, monthStr] = yearMonth.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Applies a day of the month (1-31) to a YYYY-MM month string, clamping to the month's length.
 */
function applyDayToMonth(yearMonth: string, day: number): string {
  const [yearStr, monthStr] = yearMonth.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInMonth);
  return `${yearMonth}-${String(clampedDay).padStart(2, "0")}`;
}

/**
 * Computes a deterministic billing due day (1-28) for an account based on its name/id.
 */
export function deriveAccountDueDay(account: Account): number {
  const dueDay = extractDayOfMonth(account.next_payment_due_date);
  if (dueDay !== null) {
    return dueDay;
  }

  const nameLower = (account.official_name || account.name || "").toLowerCase();
  if (nameLower.includes("mortgage")) return 1;
  if (nameLower.includes("rent")) return 1;
  if (nameLower.includes("student") || nameLower.includes("nelnet")) return 8;
  if (nameLower.includes("auto") || nameLower.includes("tesla")) return 12;
  if (nameLower.includes("quest")) return 14;
  if (nameLower.includes("sapphire")) return 18;
  if (nameLower.includes("gold")) return 22;
  if (nameLower.includes("platinum") || nameLower.includes("plat")) return 26;
  if (nameLower.includes("venture")) return 24;
  if (nameLower.includes("prime") || nameLower.includes("amazon")) return 16;
  if (nameLower.includes("club")) return 20;

  // Fallback hash between 5 and 27
  let hash = 0;
  const str = account.id || account.name;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return 5 + (hash % 23);
}

export interface AccountBillDueDateResolution {
  dueDate: string;
  dueDateOverride: string | null;
  isDueDateOverridden: boolean;
  source: "liability" | "previous_override" | "saved_liability" | "heuristic";
}

/**
 * Resolves due date, statement date, and amounts due from an account's liability data.
 */
export function getAccountLiabilityAmountDue(account: Account): {
  statementAmount: number;
  minimumAmountDue: number | null;
  dueDate: string | null;
  statementDate: string | null;
} {
  const dueDate = account.next_payment_due_date || null;
  const statementDate = dueDate ? deriveStatementClosingDate(dueDate) : null;

  if (account.next_payment_amount !== null && account.next_payment_amount !== undefined) {
    const nextPaymentDollars = Number(account.next_payment_amount);
    const minDue =
      typeof account.minimum_payment_amount === "number"
        ? account.minimum_payment_amount
        : deriveMinimumPayment(account.type, nextPaymentDollars);
    return {
      statementAmount: nextPaymentDollars,
      minimumAmountDue: minDue,
      dueDate,
      statementDate,
    };
  }

  if (typeof account.minimum_payment_amount === "number") {
    return {
      statementAmount: account.minimum_payment_amount,
      minimumAmountDue: account.minimum_payment_amount,
      dueDate,
      statementDate,
    };
  }

  return {
    statementAmount: account.current_balance,
    minimumAmountDue: deriveMinimumPayment(account.type, account.current_balance),
    dueDate,
    statementDate,
  };
}

/**
 * Resolves the billing due date for an account in a target month, ordered by priority:
 * 1. attempt to use the nextPaymentDueDate from the liability for the target month
 * 2. check if this account's previous bill has been edited to manually set a due date and use that same date to guestimate for the new month in question. This can set the new bill's due date as a manual override so it can be used the next round too.
 * 3. use a saved nextPaymentDueDate on account from when a liability saved previously to guestimate the same date for the month in question (does NOT overwrite account's nextPaymentDueDate)
 * 4. fallback heuristic based on account name keywords or deterministic hash
 */
export function resolveAccountBillDueDate(
  account: Account,
  targetMonth: string,
  previousBills: Bill[] = []
): AccountBillDueDateResolution {
  // 1. attempt to use the nextPaymentDueDate from the liability like is done now
  const liabilityDueDate = account.next_payment_due_date;
  if (liabilityDueDate && liabilityDueDate.startsWith(targetMonth)) {
    return {
      dueDate: liabilityDueDate,
      dueDateOverride: null,
      isDueDateOverridden: false,
      source: "liability",
    };
  }

  // Filter previous bills for this account prior to targetMonth, sorted descending by effective date
  const prevBills = previousBills
    .filter((b) => {
      if (b.accountId !== account.id) return false;
      const effectiveDate = b.dueDateOverride || b.dueDate;
      return effectiveDate.slice(0, 7) < targetMonth;
    })
    .sort((a, b) => {
      const dateA = a.dueDateOverride || a.dueDate;
      const dateB = b.dueDateOverride || b.dueDate;
      return dateB.localeCompare(dateA);
    });

  const mostRecentPrevBill = prevBills[0];

  // 2. check if this account's previous bill has been edited to manually set a due date
  // and use that same date to guestimate for the new month in question.
  // This can set the new bill's due date as a manual override so it can be used the next round too.
  if (mostRecentPrevBill && mostRecentPrevBill.dueDateOverride) {
    const overrideDay = extractDayOfMonth(mostRecentPrevBill.dueDateOverride);
    if (overrideDay !== null) {
      const guestimatedDueDate = applyDayToMonth(targetMonth, overrideDay);
      const baseDay = extractDayOfMonth(account.next_payment_due_date) ?? deriveAccountDueDay(account);
      const baseDueDate = applyDayToMonth(targetMonth, baseDay);

      return {
        dueDate: baseDueDate,
        dueDateOverride: guestimatedDueDate,
        isDueDateOverridden: true,
        source: "previous_override",
      };
    }
  }

  // 3. use a saved nextPaymentDueDate on account from when a liability saved previously to guestimate the same date for the month in question
  // (This should NOT overwrite account's nextPaymentDueDate, that should only come from pulled data).
  if (account.next_payment_due_date) {
    const rawDay = extractDayOfMonth(account.next_payment_due_date) ?? deriveAccountDueDay(account);
    const dueDate = applyDayToMonth(targetMonth, rawDay);

    return {
      dueDate,
      dueDateOverride: null,
      isDueDateOverridden: false,
      source: "saved_liability",
    };
  }

  // 4. Fallback heuristic
  const dueDate = applyDayToMonth(targetMonth, deriveAccountDueDay(account));

  return {
    dueDate,
    dueDateOverride: null,
    isDueDateOverridden: false,
    source: "heuristic",
  };
}

/**
 * Computes minimum payment due for an account balance.
 */
export function deriveMinimumPayment(type: string, balance: number): number {
  if (balance <= 0) return 0;
  if (type === "loan") return balance; // Fixed loan installments usually require the full monthly amount
  return Math.min(balance, Math.max(25, Math.round(balance * 0.02 * 100) / 100));
}

/**
 * Checks whether a target month is within the allowable prediction horizon
 * (at most maxMonthsAhead past the reference month).
 * e.g., if referenceMonth is "2026-11" and maxMonthsAhead is 1,
 * "2026-10", "2026-11", and "2026-12" return true, but "2027-01" returns false.
 */
export function isMonthWithinHorizon(
  targetMonth: string,
  referenceMonth: string,
  maxMonthsAhead: number = 1
): boolean {
  const [tY, tM] = targetMonth.split("-").map(Number);
  const [rY, rM] = referenceMonth.split("-").map(Number);
  if (isNaN(tY) || isNaN(tM) || isNaN(rY) || isNaN(rM)) return false;

  const monthDiff = (tY - rY) * 12 + (tM - rM);
  return monthDiff <= maxMonthsAhead;
}

/**
 * Derives a consistent monthly installment amount for loan/mortgage bills based on
 * previous bills or prior payment amounts, falling back to current_balance if no history.
 */
export function deriveLoanMonthlyAmount(
  account: Account,
  previousBills: Bill[] = [],
  transactions: Transaction[] = []
): number {
  // 1. Look for valid previous bills for this account whose statementAmount is a realistic installment
  // (i.e. not storing the entire principal loan balance >= 50% of current_balance, unless the account balance is tiny)
  const prevBills = previousBills
    .filter((b) => {
      if (b.accountId !== account.id || b.statementAmount <= 0) return false;
      // If current balance is substantial (> $500), reject previous bills that stored the full balance (>= 50% of balance)
      if (account.current_balance > 500 && b.statementAmount >= account.current_balance * 0.5) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const dateA = a.dueDateOverride || a.dueDate;
      const dateB = b.dueDateOverride || b.dueDate;
      return dateB.localeCompare(dateA);
    });

  if (prevBills.length > 0) {
    return prevBills[0].statementAmount;
  }

  // 2. Look for past payment transactions matching this loan
  if (transactions && transactions.length > 0) {
    const loanNameTokens = (account.official_name || account.name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2 && t !== "the" && t !== "and" && t !== "plaid");

    const subtype = (account.subtype || "").toLowerCase();

    const matchingTx = transactions
      .filter((t) => {
        const amt = Math.abs(t.amount);
        if (amt <= 0) return false;
        // Don't match transactions that equal or exceed the total principal balance
        if (account.current_balance > 500 && amt >= account.current_balance * 0.5) return false;

        // Condition A: direct transaction on the loan account (credit or payment)
        if (t.account_id === account.id) {
          return true;
        }

        // Condition B: payment transaction by category matching loan subtype
        const cat = (t.category || "").toUpperCase();
        const catDet = (t.category_detailed || "").toUpperCase();
        const isLoanCat = cat.includes("LOAN") || catDet.includes("LOAN");

        if (subtype.includes("mortgage") && (catDet.includes("MORTGAGE") || isLoanCat)) {
          if (catDet.includes("MORTGAGE")) return true;
        }
        if ((subtype.includes("auto") || subtype.includes("car")) && (catDet.includes("CAR") || catDet.includes("AUTO") || isLoanCat)) {
          if (catDet.includes("CAR") || catDet.includes("AUTO")) return true;
        }
        if (subtype.includes("student") && (catDet.includes("STUDENT") || isLoanCat)) {
          if (catDet.includes("STUDENT")) return true;
        }

        // Condition C: description / name matching loan account keywords
        const txName = (t.name || "").toLowerCase();
        const matchesName = loanNameTokens.length > 0 && loanNameTokens.some((tok) => txName.includes(tok));
        if (matchesName && isLoanCat) return true;

        if (account.mask && t.name?.includes(account.mask)) return true;

        return false;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    if (matchingTx.length > 0) {
      return Math.abs(matchingTx[0].amount);
    }
  }

  return account.current_balance;
}

/**
 * Calculates the statement closing date, which is exactly 1 month prior to the bill's due date.
 * (e.g. for a bill due on "2026-11-18", the statement closing date was "2026-10-18").
 */
export function deriveStatementClosingDate(dueDateStr: string, knownDueDay?: number | null): string {
  const dueMonth = dueDateStr.slice(0, 7);
  const day = knownDueDay ?? extractDayOfMonth(dueDateStr) ?? 1;
  return applyDayToMonth(shiftYearMonth(dueMonth, -1), day);
}

/**
 * Derives the revolving credit card statement amount by summing non-payment transactions
 * in the billing cycle preceding the statement closing date.
 * - Start date: Exactly 1 month prior to the statement date (i.e. 2 months prior to due date), exclusive.
 * - End date: Statement date (inclusive).
 */
export function deriveCreditCardBillAmount(
  account: Account,
  effectiveDueDate: string,
  statementDate: string | null,
  transactions: Transaction[] = [],
  bill?: Bill | null
): number {
  if (!transactions || transactions.length === 0) {
    return 0;
  }

  const isOverridden = Boolean(bill?.dueDateOverride || bill?.isDueDateOverridden);
  const knownDueDay = !isOverridden ? extractDayOfMonth(account.next_payment_due_date) : null;
  const cycleEndStr = statementDate || deriveStatementClosingDate(effectiveDueDate, knownDueDay);
  const cycleEndMonth = cycleEndStr.slice(0, 7);
  const cycleStartStr =
    knownDueDay !== null && cycleEndStr === applyDayToMonth(cycleEndMonth, knownDueDay)
      ? applyDayToMonth(shiftYearMonth(cycleEndMonth, -1), knownDueDay)
      : deriveStatementClosingDate(cycleEndStr);

  const cycleTxs = transactions.filter((tx) => {
    if (tx.account_id && tx.account_id !== account.id) return false;
    if (!tx.date || tx.date <= cycleStartStr) return false;
    if (tx.date > cycleEndStr) return false;

    // Exclude payment credits so we sum actual purchases/charges/refunds
    if (isPaymentTransaction(tx, account, bill || undefined)) {
      return false;
    }
    return true;
  });

  if (cycleTxs.length === 0) {
    return 0;
  }

  const netAmount = cycleTxs.reduce((sum, tx) => sum + (tx.amount || 0), 0);
  const rounded = Math.round(netAmount * 100) / 100;
  return Math.max(0, rounded);
}

export const CC_PAYMENT_KEYWORDS =
  /\b(?:autopay|auto-pay|automatic\s+payment|payment\s*-\s*thank(?:\s*you)?|payment\s+thank\s+you|thank\s+you\s+for\s+your\s+payment|credit\s*card\s+(?:epay|payment|autopay)|card\s+payment|epay(?:\s+to|\s+payment)?|e-payment|online\s+payment\s*-\s*thank|mobile\s+payment\s*-\s*thank|payment\s+received\s*-\s*thank|payment\s+received|bill\s+payment|loan\s+payment|mortgage\s+payment|monthly\s+payment|installment\s+payment)\b/i;

export interface GuessedPaymentResult {
  isPaid: boolean;
  paidDate: string | null;
  isGuessedPaid: boolean;
  transaction?: Transaction;
  transactions?: Transaction[];
  paidTransactionIds?: string[];
}

/**
 * Checks if a single transaction indicates a payment made to an account for a bill.
 */
export function isPaymentTransaction(
  tx: Transaction,
  account: Account | null,
  bill?: Bill | null
): boolean {
  // Must be for the bill's account
  if (bill?.accountId && tx.account_id && tx.account_id !== bill.accountId) {
    return false;
  }

  const name = tx.name || "";
  const merchant = tx.merchant_name || "";
  const category = (tx.category || "").toLowerCase();
  const categoryDetailed = (tx.category_detailed || "").toLowerCase();
  const accType = (account?.type || "").toLowerCase();

  // Only payments made on credit card or loan accounts
  if (accType && accType !== "credit" && accType !== "loan") {
    return false;
  }
  if (!accType && bill && !isLoanBill(bill, account) && (bill.category || "").toLowerCase() !== "credit cards") {
    return false;
  }

  // 1. Description matches payment keywords (e.g. "AUTOMATIC PAYMENT - THANK", "AUTOPAY", "PAYMENT - THANK YOU")
  if (CC_PAYMENT_KEYWORDS.test(name) || CC_PAYMENT_KEYWORDS.test(merchant)) {
    return true;
  }

  // 2. Category matches loan or credit card payments
  if (
    categoryDetailed.includes("loan_payments") ||
    categoryDetailed.includes("credit_card_payment") ||
    category.includes("loan_payments")
  ) {
    return true;
  }

  // 3. General cashflow check for credit/loan payments (negative amount not from retailer refund)
  if (
    isCreditCardOrLoanPayment({
      ...tx,
      merchantName: tx.merchant_name,
      categoryDetailed: tx.category_detailed,
      account,
    })
  ) {
    return true;
  }

  // 4. Negative amount matching bill statement amount or minimum due
  if (bill && tx.amount < 0) {
    const posAmt = Math.abs(tx.amount);
    if (
      Math.abs(posAmt - bill.statementAmount) < 0.01 ||
      (bill.minimumAmountDue && Math.abs(posAmt - bill.minimumAmountDue) < 0.01)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Evaluates transactions for a bill's account within the 30-day window following the statement date
 * to guess if a payment was made on that account. Returns null if the bill was manually overridden by user.
 * A payment transaction can only apply to a statement preceding the statement being issued, and each payment
 * transaction can be applied to only one bill.
 */
export function guessBillPayment(
  bill: Bill,
  account: Account | null,
  transactions: Transaction[],
  usedPaymentTxIds?: Set<string>
): GuessedPaymentResult | null {
  // If user explicitly overrode the bill's paid status, respect manual setting
  if (bill.isPaidOverridden) {
    return null;
  }

  // If already marked paid, respect existing paid status
  if (bill.isPaid) {
    return {
      isPaid: true,
      paidDate: bill.paidDate || bill.dueDate,
      isGuessedPaid: false,
      paidTransactionIds: bill.paidTransactionIds || [],
    };
  }

  // If statement balance is 0 or less, automatically mark as paid
  if (bill.statementAmount <= 0) {
    return {
      isPaid: true,
      paidDate: bill.paidDate || bill.dueDateOverride || bill.dueDate,
      isGuessedPaid: true,
      paidTransactionIds: [],
    };
  }

  // Only check transactions when an account is linked to the bill
  if (!bill.accountId || !transactions || transactions.length === 0) {
    return {
      isPaid: false,
      paidDate: null,
      isGuessedPaid: false,
      paidTransactionIds: [],
    };
  }

  const isLoan = isLoanBill(bill, account);

  let windowStartStr: string;
  let windowEndStr: string;

  const effectiveDueDate = bill.dueDateOverride || bill.dueDate;
  if (isLoan) {
    // For loans, a payment made is affiliated with the current month's bill.
    // Unlike credit cards (where a statement indicates the amount due for the next month),
    // loans do not have a statement lag; payments in the month pay that month's bill.
    // We allow payments within the calendar month of the bill, as well as early payments
    // made up to 6 days prior to the 1st (e.g. Sept 25-30 for an Oct 1 mortgage payment).
    const billMonth = effectiveDueDate.slice(0, 7);
    const [yStr, mStr] = billMonth.split("-");
    const yNum = parseInt(yStr, 10);
    const mNum = parseInt(mStr, 10);
    const daysInBillMonth = new Date(yNum, mNum, 0).getDate();

    const earlyDate = new Date(Date.UTC(yNum, mNum - 1, 1));
    earlyDate.setUTCDate(earlyDate.getUTCDate() - 6);
    windowStartStr = earlyDate.toISOString().slice(0, 10);
    windowEndStr = `${billMonth}-${String(daysInBillMonth).padStart(2, "0")}`;
  } else {
    // For credit cards, a statement is issued 1 month before the due date (statement closing date).
    // Payments made between the statement closing date and the due date (or past due / overdue period)
    // pay down this bill. We allow matching from statement closing date up to 30 days past due.
    const statementDate =
      bill.statementDate && bill.statementDate < effectiveDueDate
        ? bill.statementDate
        : deriveStatementClosingDate(effectiveDueDate);
    windowStartStr = statementDate;
    windowEndStr = getBillPastDueDate(effectiveDueDate);
  }

  // Strictly filter transactions belonging to this bill's account within the window
  // and ensure each payment transaction can only be applied to one bill
  const matchingTxs = transactions.filter((tx) => {
    if (tx.account_id && tx.account_id !== bill.accountId) {
      return false;
    }
    if (usedPaymentTxIds && usedPaymentTxIds.has(tx.id)) {
      return false;
    }
    if (!tx.date || tx.date < windowStartStr || tx.date > windowEndStr) {
      return false;
    }
    return isPaymentTransaction(tx, account, bill);
  });

  if (matchingTxs.length > 0) {
    // Sort descending by date to pick the latest payment date
    matchingTxs.sort((a, b) => b.date.localeCompare(a.date));
    const bestMatch = matchingTxs[0];

    // Mark matched transaction IDs as used so they cannot be claimed by another bill
    if (usedPaymentTxIds) {
      for (const t of matchingTxs) {
        usedPaymentTxIds.add(t.id);
      }
    }

    return {
      isPaid: true,
      paidDate: bestMatch.date,
      isGuessedPaid: true,
      transaction: bestMatch,
      transactions: matchingTxs,
      paidTransactionIds: matchingTxs.map((t) => t.id),
    };
  }

  return {
    isPaid: false,
    paidDate: null,
    isGuessedPaid: false,
    paidTransactionIds: [],
  };
}

export class BillsService {
  private readonly inFlightCalendars = new Map<string, Promise<BillsCalendarData>>();

  constructor(private readonly repository: BillRepositoryPort = new PrismaBillAdapter()) {}

  /**
   * Retrieves all bills, summary statistics, and notification settings for a specific month.
   */
  async getBillsCalendar(
    userId: string,
    month?: string,
    referenceNow: Date = new Date()
  ): Promise<BillsCalendarData> {
    const todayStr = referenceNow.toISOString().slice(0, 10);
    const targetMonth = month || todayStr.slice(0, 7);
    const screenKey = `bills:${targetMonth}`;

    const cached = screenCache.get<BillsCalendarData>(userId, screenKey);
    if (cached) {
      return cached;
    }

    const inFlightKey = `${userId}:${targetMonth}:${todayStr}`;
    const existingRequest = this.inFlightCalendars.get(inFlightKey);
    if (existingRequest) {
      return existingRequest;
    }

    const requestPromise = this.computeBillsCalendar(
      userId,
      targetMonth,
      todayStr,
      referenceNow
    ).finally(() => {
      this.inFlightCalendars.delete(inFlightKey);
    });

    this.inFlightCalendars.set(inFlightKey, requestPromise);
    return requestPromise;
  }

  private async computeBillsCalendar(
    userId: string,
    targetMonth: string,
    todayStr: string,
    referenceNow: Date
  ): Promise<BillsCalendarData> {
    const screenKey = `bills:${targetMonth}`;
    const currentMonthStr = todayStr.slice(0, 7);
    const isPastMonth = targetMonth < currentMonthStr;

    // 1. Fetch user accounts & stored bills
    const allAccounts = await this.repository.getAccounts({ userId });
    const allUserBills = await this.repository.getBills(userId);
    const storedBills = allUserBills.filter((b) => {
      const effectiveDueDate = b.dueDateOverride || b.dueDate;
      return effectiveDueDate.startsWith(targetMonth);
    });

    const accountMap = new Map<string, Account>();
    const accountsWithBillsInMonth = new Set<string>();
    for (const acc of allAccounts) {
      accountMap.set(acc.id, acc);
    }
    for (const sb of storedBills) {
      if (sb.accountId) {
        accountsWithBillsInMonth.add(sb.accountId);
      }
    }

    // 2. Pre-fetch transactions only for accounts that may need derivation or live matching.
    // For past months, accounts that already have a persisted row do not need re-derivation.
    const accountsForTxFetch = isPastMonth
      ? allAccounts.filter(
          (acc) =>
            (acc.type === "credit" || acc.type === "loan") &&
            !accountsWithBillsInMonth.has(acc.id)
        )
      : allAccounts;

    const accountTransactionsMap = await this.fetchAccountTransactionsForMonth(
      targetMonth,
      accountsForTxFetch
    );

    // 3. Build merged map of stored bills, live liability bills, and payment transaction bills
    const mergedBills = await this.buildMergedBillsForMonth(
      userId,
      targetMonth,
      storedBills,
      allAccounts,
      allUserBills,
      accountTransactionsMap,
      todayStr,
      referenceNow
    );

    // 4. Enrich bills with status, days remaining, automatic payment guessing, and transaction amounts
    const enrichedBills = await this.enrichBills(
      userId,
      targetMonth,
      mergedBills,
      accountMap,
      allUserBills,
      accountTransactionsMap,
      todayStr
    );

    // 5. Compute summary statistics
    const summary = this.computeCalendarSummary(enrichedBills);

    // 6. Fetch or default notification settings
    const notificationSettings = await this.resolveNotificationSettings(userId, referenceNow);

    const calendarData: BillsCalendarData = {
      month: targetMonth,
      bills: enrichedBills,
      summary,
      notificationSettings,
    };

    screenCache.set(userId, screenKey, calendarData);
    return calendarData;
  }

  /**
   * Retrieves unified billing cycle items for a user and month, consolidating
   * statement dates, balances, sources, due dates, and payment states into a single contract.
   */
  async getBillingCycleItems(
    userId: string,
    month?: string,
    referenceNow?: Date
  ): Promise<BillingCycleItem[]> {
    const calendarData = await this.getBillsCalendar(userId, month, referenceNow);
    return calendarData.bills;
  }

  /**
   * Builds the initial merged list of stored bills, live liability bills, and payment transaction bills.
   * Only plots bills if:
   * 1. Stored bill exists in DB
   * 2. Live liability has next_payment_due_date matching targetMonth
   * 3. Previous bill has a user manual due date override that carries over
   * 4. A payment transaction occurred for the account in targetMonth
   */
  private async buildMergedBillsForMonth(
    userId: string,
    targetMonth: string,
    storedBills: Bill[],
    allAccounts: Account[],
    allUserBills: Bill[],
    accountTransactionsMap: Map<string, Transaction[]>,
    todayStr: string,
    referenceNow: Date
  ): Promise<Bill[]> {
    const mergedBillsMap = new Map<string, Bill>();
    const accountsWithBillsInMonth = new Set<string>();

    for (const sb of storedBills) {
      const effectiveDueDate = sb.dueDateOverride || sb.dueDate;
      const key = sb.accountId ? `${sb.accountId}_${effectiveDueDate}` : sb.id;
      mergedBillsMap.set(key, sb);
      if (sb.accountId) {
        accountsWithBillsInMonth.add(sb.accountId);
      }
    }

    const currentMonthStr = todayStr.slice(0, 7);
    const isPastMonth = targetMonth < currentMonthStr;

    const liabilityAccounts = allAccounts.filter(
      (a) => a.type === "credit" || a.type === "loan"
    );

    for (const acc of liabilityAccounts) {
      if (accountsWithBillsInMonth.has(acc.id)) {
        continue;
      }

      const liabilityDue = getAccountLiabilityAmountDue(acc);
      const liabilityDueDate = liabilityDue.dueDate;
      const knownDueMonth = liabilityDueDate ? liabilityDueDate.slice(0, 7) : null;
      const knownDueDay = extractDayOfMonth(liabilityDueDate);
      const hasLiveLiability = Boolean(liabilityDueDate && liabilityDueDate.startsWith(targetMonth));
      const isBeforeKnownDueDate = Boolean(knownDueMonth && targetMonth < knownDueMonth);

      const dueInfo = resolveAccountBillDueDate(acc, targetMonth, allUserBills);
      const hasPreviousOverride = dueInfo.source === "previous_override";

      // Check if any payment transaction occurred for this account in targetMonth
      const accTxs = accountTransactionsMap.get(acc.id) || [];
      const paymentTxsInTargetMonth = accTxs.filter((tx) => {
        if (!tx.date || !tx.date.startsWith(targetMonth)) return false;
        return isPaymentTransaction(tx, acc);
      });

      // A bill should only be plotted if:
      // 1. Live liability is reported matching targetMonth
      // 2. Or (for current/past months) a previous user override exists, targetMonth precedes known next_payment_due_date, or a payment tx occurred
      // Discontinue predicting future statement amounts without reported liability!
      const isFutureMonth = targetMonth > currentMonthStr;
      if (isFutureMonth) {
        if (!hasLiveLiability || !isMonthWithinHorizon(targetMonth, currentMonthStr, 1)) {
          continue;
        }
      } else {
        if (!(hasLiveLiability || hasPreviousOverride || isBeforeKnownDueDate || paymentTxsInTargetMonth.length > 0)) {
          continue;
        }
      }

      let dueDate: string;
      let dueDateOverride: string | null = null;
      let isDueDateOverridden = false;
      const isPaid = false;
      const paidDate: string | null = null;
      const paidTransactionIds: string[] = [];
      let statementAmount: number;
      let minDue: number | null;
      let derivedStatementDate: string | null = null;

      if (hasLiveLiability) {
        dueDate = liabilityDueDate!;
        dueDateOverride = null;
        isDueDateOverridden = false;
        statementAmount = liabilityDue.statementAmount;
        minDue = liabilityDue.minimumAmountDue;
        derivedStatementDate = liabilityDue.statementDate || deriveStatementClosingDate(dueDate, knownDueDay);
      } else if (isBeforeKnownDueDate) {
        // Months before known next_payment_due_date:
        // Use the known due date (or carried manual override) to extract the day of month for dueDate and statement cycle end.
        dueDate = dueInfo.dueDate;
        dueDateOverride = dueInfo.dueDateOverride;
        isDueDateOverridden = dueInfo.isDueDateOverridden;
        const effectiveDue = dueDateOverride || dueDate;
        derivedStatementDate = deriveStatementClosingDate(
          effectiveDue,
          isDueDateOverridden ? null : knownDueDay
        );

        if (isLoanBill(null, acc)) {
          if (
            (acc.next_payment_amount !== null && acc.next_payment_amount !== undefined) ||
            typeof acc.minimum_payment_amount === "number"
          ) {
            statementAmount = liabilityDue.statementAmount;
            minDue = liabilityDue.minimumAmountDue;
          } else if (paymentTxsInTargetMonth.length > 0) {
            const totalPayments =
              Math.round(
                paymentTxsInTargetMonth.reduce((sum, tx) => sum + Math.abs(tx.amount), 0) * 100
              ) / 100;
            statementAmount = totalPayments;
            minDue = totalPayments;
          } else {
            statementAmount = deriveLoanMonthlyAmount(acc, allUserBills, accTxs);
            minDue = deriveMinimumPayment(acc.type, statementAmount);
          }
        } else {
          statementAmount = deriveCreditCardBillAmount(
            acc,
            effectiveDue,
            derivedStatementDate,
            accTxs
          );
          minDue = deriveMinimumPayment(acc.type, statementAmount);
        }
      } else if (hasPreviousOverride) {
        dueDate = dueInfo.dueDate;
        dueDateOverride = dueInfo.dueDateOverride;
        isDueDateOverridden = dueInfo.isDueDateOverridden;
        statementAmount = liabilityDue.statementAmount;
        minDue = liabilityDue.minimumAmountDue;
      } else {
        // Plotted from payment transaction when no known next_payment_due_date precedes targetMonth:
        // "For older months the statement should be built from the payment made."
        const primaryTx = paymentTxsInTargetMonth[0];
        dueDate = primaryTx.date;
        const totalPayments = paymentTxsInTargetMonth.reduce(
          (sum, tx) => sum + Math.abs(tx.amount),
          0
        );
        statementAmount = totalPayments;
        minDue = totalPayments;
      }

      const effectiveDueDate = dueDateOverride || dueDate;
      const key = `${acc.id}_${effectiveDueDate}`;

      if (!mergedBillsMap.has(key)) {
        const autoPaidZero = statementAmount <= 0;
        if (dueInfo.source === "previous_override" && !isPastMonth && !isBeforeKnownDueDate) {
          const statementDate = derivedStatementDate || deriveStatementClosingDate(effectiveDueDate);
          const isFinalized = todayStr >= statementDate;
          const persistedBill = await this.repository.upsertBill({
            userId,
            accountId: acc.id,
            name: acc.official_name || acc.name,
            statementAmount,
            minimumAmountDue: minDue,
            dueDate,
            dueDateOverride,
            isDueDateOverridden: true,
            statementDate,
            source: "manual",
            isFinalized,
            isPaid: autoPaidZero,
            paidDate: autoPaidZero ? effectiveDueDate : null,
            isPaidOverridden: false,
            paidTransactionIds,
            autoPayEnabled: false,
            category: acc.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
            notes: null,
          });
          mergedBillsMap.set(key, persistedBill);
        } else {
          const statementDate = derivedStatementDate || deriveStatementClosingDate(effectiveDueDate);
          const isFinalized = isBeforeKnownDueDate ? true : todayStr >= statementDate;
          const source = dueInfo.source === "previous_override"
            ? "manual"
            : hasLiveLiability
            ? "plaid_liability"
            : "transaction_derived";

          mergedBillsMap.set(key, {
            id: `derived_${acc.id}_${dueDate}`,
            userId,
            accountId: acc.id,
            name: acc.official_name || acc.name,
            statementAmount,
            minimumAmountDue: minDue,
            dueDate,
            dueDateOverride,
            isDueDateOverridden,
            statementDate,
            source,
            isFinalized,
            isPaid,
            paidDate,
            isPaidOverridden: false,
            paidTransactionIds,
            autoPayEnabled: false,
            category: acc.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
            notes: null,
            createdAt: referenceNow.toISOString(),
            updatedAt: referenceNow.toISOString(),
          });
        }
      }
    }

    return Array.from(mergedBillsMap.values());
  }

  /**
   * Queries relevant account transactions for payment guessing, transaction-based bill plotting, and credit card billing cycles.
   */
  private async fetchAccountTransactionsForMonth(
    targetMonth: string,
    allAccounts: Account[]
  ): Promise<Map<string, Transaction[]>> {
    const accountIdsToFetch = new Set<string>();

    for (const acc of allAccounts) {
      if (acc.type === "credit" || acc.type === "loan" || acc.type === "depository") {
        accountIdsToFetch.add(acc.id);
      }
    }

    const [yearStr, monthStr] = targetMonth.split("-");
    const yearNum = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);

    // Query from 2 months before targetMonth so full statement cycles (M-2..M-1) are covered,
    // and up to 35 days past end of targetMonth for credit card statement payment windows.
    const queryStartDate = new Date(Date.UTC(yearNum, monthNum - 3, 1)).toISOString().slice(0, 10);
    const endOfTargetMonthTime = Date.UTC(yearNum, monthNum, 0);
    const queryEndTime = endOfTargetMonthTime + 35 * 24 * 60 * 60 * 1000;
    const queryEndDate = new Date(queryEndTime).toISOString().slice(0, 10);

    const accountTransactionsMap = new Map<string, Transaction[]>();
    if (accountIdsToFetch.size > 0) {
      await Promise.all(
        Array.from(accountIdsToFetch).map(async (accId) => {
          try {
            const txs = await this.repository.getTransactionsForAccount(accId, {
              startDate: queryStartDate,
              endDate: queryEndDate,
              orderByDate: "desc",
            });
            accountTransactionsMap.set(accId, txs);
          } catch (err) {
            console.error(`Failed to fetch transactions for account ${accId}:`, err);
            accountTransactionsMap.set(accId, []);
          }
        })
      );
    }

    return accountTransactionsMap;
  }

  /**
   * Enriches raw bills with live transaction amounts, payment status, remaining days, and account metadata.
   */
  private async enrichBills(
    userId: string,
    targetMonth: string,
    mergedBills: Bill[],
    accountMap: Map<string, Account>,
    allUserBills: Bill[],
    accountTransactionsMap: Map<string, Transaction[]>,
    todayStr: string
  ): Promise<EnrichedBillItem[]> {
    const currentMonthStr = todayStr.slice(0, 7);
    const isPastMonth = targetMonth < currentMonthStr;
    const enrichedBills: EnrichedBillItem[] = [];
    const usedPaymentTxIds = new Set<string>();

    for (const b of mergedBills) {
      if (b.isPaid && b.paidTransactionIds && b.paidTransactionIds.length > 0) {
        for (const txId of b.paidTransactionIds) {
          usedPaymentTxIds.add(txId);
        }
      }
    }

    // Sort bills by statement/due date ascending so older statements match payments first
    const sortedBills = [...mergedBills].sort((a, b) => {
      const dateA = a.dueDateOverride || a.dueDate;
      const dateB = b.dueDateOverride || b.dueDate;
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return a.name.localeCompare(b.name);
    });

    // Batch-load any paidTransactionIds not present in accountTransactionsMap
    // (e.g. persisted past-month bills where full account transaction fetch was skipped)
    const missingPaidTxIds = new Set<string>();
    for (const b of sortedBills) {
      if (b.isPaid && b.paidTransactionIds && b.paidTransactionIds.length > 0) {
        const accTxs = b.accountId ? (accountTransactionsMap.get(b.accountId) || []) : [];
        const localIds = new Set(accTxs.map((t) => t.id));
        for (const txId of b.paidTransactionIds) {
          if (!localIds.has(txId)) {
            missingPaidTxIds.add(txId);
          }
        }
      }
    }

    const extraTransactionsMap = new Map<string, Transaction>();
    if (missingPaidTxIds.size > 0) {
      const ids = Array.from(missingPaidTxIds);
      const extra = await this.repository.getTransactions({
        userId,
        transactionIds: ids,
        limit: Math.max(50, ids.length),
      });
      for (const tx of extra.transactions) {
        extraTransactionsMap.set(tx.id, tx);
      }
    }

    for (const bill of sortedBills) {
      const acc = bill.accountId ? accountMap.get(bill.accountId) : null;
      const effectiveBill: Bill = { ...bill };
      const originalDueDate = effectiveBill.dueDate;
      const originalDueDateOverride = effectiveBill.dueDateOverride ?? null;
      const effectiveDueDate = originalDueDateOverride || originalDueDate;
      const isStoredBill = !effectiveBill.id.startsWith("derived_");
      const isPersistedPastBill = isPastMonth && isStoredBill;
      const isBeforeKnownDueDate = Boolean(
        acc?.next_payment_due_date && targetMonth < acc.next_payment_due_date.slice(0, 7)
      );

      let isGuessedPaid = false;
      let effectivePaidTxIds: string[] = effectiveBill.paidTransactionIds || [];
      let paidTransactions: Transaction[] = [];

      if (isPersistedPastBill) {
        // Past-month bills that are already persisted should not be re-derived or re-evaluated
        if (!effectiveBill.statementDate) {
          effectiveBill.statementDate = deriveStatementClosingDate(effectiveDueDate);
        }
        if (!effectiveBill.source) {
          effectiveBill.source = effectiveBill.accountId ? "transaction_derived" : "manual";
        }
        if (effectiveBill.isFinalized === undefined) {
          effectiveBill.isFinalized = todayStr >= effectiveBill.statementDate;
        }
        isGuessedPaid = Boolean(
          effectiveBill.isPaid &&
          !effectiveBill.isPaidOverridden &&
          (effectivePaidTxIds.length > 0 || effectiveBill.statementAmount <= 0)
        );
      } else {
        // For account bills: synchronize statement and bill amount from liability or payments
        const wasStoredPaid = effectiveBill.isPaid;
        const wasAutoZeroPaid =
          isStoredBill &&
          effectiveBill.isPaid &&
          !effectiveBill.isPaidOverridden &&
          effectiveBill.statementAmount <= 0 &&
          effectivePaidTxIds.length === 0;

        if (effectiveBill.accountId && acc) {
          const liabilityDue = getAccountLiabilityAmountDue(acc);
          const isLiabilityMonth = Boolean(
            liabilityDue.dueDate && liabilityDue.dueDate.startsWith(targetMonth)
          );

          const accTxs = accountTransactionsMap.get(effectiveBill.accountId) || [];
          const paymentTxsInMonth = accTxs.filter(
            (tx) => tx.date && tx.date.startsWith(targetMonth) && isPaymentTransaction(tx, acc)
          );

          const isExplicitPaidBill = isStoredBill && effectiveBill.isPaid && !wasAutoZeroPaid;

          if (isLiabilityMonth) {
            // Month in question is the month from liability:
            // "the statement should pull from that when the month in question is the month from the liability."
            const hasExplicitLiability = Boolean(
              (acc.next_payment_amount !== null && acc.next_payment_amount !== undefined) ||
              typeof acc.minimum_payment_amount === "number"
            );

            if (hasExplicitLiability || !isStoredBill) {
              if (!isExplicitPaidBill && !effectiveBill.isPaidOverridden) {
                effectiveBill.statementAmount = liabilityDue.statementAmount;
                effectiveBill.minimumAmountDue = liabilityDue.minimumAmountDue;
                if (wasAutoZeroPaid && effectiveBill.statementAmount > 0) {
                  effectiveBill.isPaid = false;
                  effectiveBill.paidDate = null;
                }
              }

              const statementDate = liabilityDue.statementDate || deriveStatementClosingDate(effectiveDueDate);
              const isFinalized = todayStr >= statementDate;

              effectiveBill.statementDate = statementDate;
              effectiveBill.source = "plaid_liability";
              effectiveBill.isFinalized = isFinalized;
            }
          } else if (isStoredBill) {
            // Stored bill in DB already has statementAmount, minimumAmountDue, statementDate, source, isFinalized
            if (!effectiveBill.statementDate) {
              effectiveBill.statementDate = deriveStatementClosingDate(effectiveDueDate);
            }
            if (!effectiveBill.source) {
              effectiveBill.source = "transaction_derived";
            }
            if (effectiveBill.isFinalized === undefined) {
              effectiveBill.isFinalized = todayStr >= effectiveBill.statementDate;
            }
          } else if (isBeforeKnownDueDate) {
            // Month before known next_payment_due_date: preserve cycle-derived amount from buildMergedBillsForMonth
            if (!effectiveBill.statementDate) {
              effectiveBill.statementDate = deriveStatementClosingDate(
                effectiveDueDate,
                effectiveBill.dueDateOverride ? null : extractDayOfMonth(liabilityDue.dueDate)
              );
            }
            if (!effectiveBill.source) {
              effectiveBill.source = "transaction_derived";
            }
            effectiveBill.isFinalized = true;
          } else if (isPastMonth && paymentTxsInMonth.length > 0) {
            // "For older months the statement should be built from the payment made." (fallback when next_payment_due_date is null)
            const totalPayments = Math.round(
              paymentTxsInMonth.reduce((sum, tx) => sum + Math.abs(tx.amount), 0) * 100
            ) / 100;
            if (!effectiveBill.isPaidOverridden) {
              effectiveBill.statementAmount = totalPayments;
              effectiveBill.minimumAmountDue = totalPayments;
            }

            const statementDate = deriveStatementClosingDate(effectiveDueDate);
            effectiveBill.statementDate = statementDate;
            if (effectiveBill.source !== "manual") {
              effectiveBill.source = "transaction_derived";
            }
            effectiveBill.isFinalized = true;
          } else {
            const statementDate = deriveStatementClosingDate(effectiveDueDate);
            effectiveBill.statementDate = statementDate;
            effectiveBill.source = effectiveBill.source || "transaction_derived";
            effectiveBill.isFinalized = todayStr >= statementDate;
          }
        } else {
          const statementDate = deriveStatementClosingDate(effectiveDueDate);
          effectiveBill.statementDate = effectiveBill.statementDate || statementDate;
          effectiveBill.source = effectiveBill.source || "manual";
          effectiveBill.isFinalized = effectiveBill.isFinalized ?? (todayStr >= (effectiveBill.statementDate || effectiveDueDate));
        }

        // Guess paid status from transactions or zero balance if unpaid and not overridden
        if (!effectiveBill.isPaid && !effectiveBill.isPaidOverridden) {
          const txs = effectiveBill.accountId ? (accountTransactionsMap.get(effectiveBill.accountId) || []) : [];
          const guess = guessBillPayment(effectiveBill, acc || null, txs, usedPaymentTxIds);
          if (guess && guess.isPaid) {
            effectiveBill.isPaid = true;
            effectiveBill.paidDate = guess.paidDate;
            isGuessedPaid = guess.isGuessedPaid;
            effectivePaidTxIds = guess.paidTransactionIds || (guess.transaction ? [guess.transaction.id] : []);
            if (guess.transactions && guess.transactions.length > 0) {
              paidTransactions = guess.transactions;
            } else if (guess.transaction) {
              paidTransactions = [guess.transaction];
            }
          }
        }

        // Persist paid status when a stored current-month bill arrives with <= $0 balance
        // or was finalized before next_payment_due_date and later receives a matching payment transaction.
        // Also revert an auto-zero-paid row if a new > $0 balance arrives without a matching payment.
        const shouldPersistAutoZeroPaid = effectiveBill.statementAmount <= 0;
        if (
          isStoredBill &&
          !isPastMonth &&
          !effectiveBill.isPaidOverridden &&
          !wasStoredPaid &&
          effectiveBill.isPaid &&
          isGuessedPaid &&
          (isBeforeKnownDueDate || shouldPersistAutoZeroPaid)
        ) {
          await this.repository.markBillPaid(
            effectiveBill.id,
            userId,
            true,
            effectiveBill.paidDate || undefined,
            false,
            effectivePaidTxIds
          );
        } else if (
          isStoredBill &&
          !isPastMonth &&
          !effectiveBill.isPaidOverridden &&
          wasAutoZeroPaid &&
          !effectiveBill.isPaid
        ) {
          await this.repository.markBillPaid(
            effectiveBill.id,
            userId,
            false,
            undefined,
            false,
            []
          );
        }
      }

      // If bill is paid and has paidTransactionIds, resolve the transaction objects
      if (effectiveBill.isPaid && effectivePaidTxIds.length > 0 && paidTransactions.length === 0) {
        const txs = effectiveBill.accountId ? (accountTransactionsMap.get(effectiveBill.accountId) || []) : [];
        const localMap = new Map(txs.map((t) => [t.id, t]));
        for (const txId of effectivePaidTxIds) {
          const found = localMap.get(txId) || extraTransactionsMap.get(txId);
          if (found) {
            paidTransactions.push(found);
          }
        }
      }

      // Persist newly derived bills for past months and months before the known next_payment_due_date,
      // since new transactions cannot affect those finalized statements.
      if ((isPastMonth || isBeforeKnownDueDate) && !isStoredBill) {
        const persisted = await this.repository.upsertBill({
          userId,
          accountId: effectiveBill.accountId ?? null,
          name: effectiveBill.name,
          statementAmount: effectiveBill.statementAmount,
          minimumAmountDue: effectiveBill.minimumAmountDue ?? null,
          dueDate: originalDueDate,
          dueDateOverride: originalDueDateOverride,
          isDueDateOverridden: Boolean(originalDueDateOverride),
          statementDate: effectiveBill.statementDate ?? null,
          source: effectiveBill.source ?? "transaction_derived",
          isFinalized: effectiveBill.isFinalized ?? true,
          isPaid: effectiveBill.isPaid,
          paidDate: effectiveBill.paidDate ?? null,
          isPaidOverridden: false,
          paidTransactionIds: effectivePaidTxIds,
          autoPayEnabled: effectiveBill.autoPayEnabled ?? false,
          category: effectiveBill.category ?? (acc?.type === "loan" ? "Loans & Mortgages" : "Credit Cards"),
          notes: effectiveBill.notes ?? null,
        });
        effectiveBill.id = persisted.id;
        effectiveBill.createdAt = persisted.createdAt;
        effectiveBill.updatedAt = persisted.updatedAt;
      }

      // Calculate days until due or late:
      // For both credit cards and loans, overdue occurs if unpaid after effectiveDueDate
      const pastDueDate = effectiveDueDate;
      const pastDueTime = new Date(`${pastDueDate}T23:59:59Z`).getTime();
      const nowTime = new Date(`${todayStr}T00:00:00Z`).getTime();
      const diffMs = pastDueTime - nowTime;
      const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24)) - 1;

      let status: BillStatus;
      if (effectiveBill.isPaid) {
        status = "paid";
      } else if (todayStr > pastDueDate) {
        status = "overdue";
      } else if (todayStr === pastDueDate) {
        status = "due_today";
      } else if (daysRemaining <= 3 && daysRemaining >= 0) {
        status = "due_soon";
      } else {
        status = "upcoming";
      }

      const cleanBill = { ...effectiveBill };
      delete cleanBill.dueDateOverride;
      enrichedBills.push({
        ...cleanBill,
        dueDate: effectiveDueDate,
        isDueDateOverridden: Boolean(effectiveBill.dueDateOverride),
        paidTransactionIds: effectivePaidTxIds,
        paidTransactions,
        status,
        daysRemaining,
        isGuessedPaid,
        account: acc
          ? {
              id: acc.id,
              name: acc.name,
              official_name: acc.official_name,
              mask: acc.mask,
              type: acc.type,
              subtype: acc.subtype,
              colorGradient: acc.color_gradient,
            }
          : null,
      });
    }

    // Sort bills by due date ascending, then name
    enrichedBills.sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.name.localeCompare(b.name);
    });

    return enrichedBills;
  }

  /**
   * Computes KPI summary metrics for calendar bills.
   */
  private computeCalendarSummary(bills: EnrichedBillItem[]): BillsCalendarSummary {
    let totalStatementDue = 0;
    let totalMinimumDue = 0;
    let totalPaidThisMonth = 0;
    let upcomingCount = 0;
    let dueSoonCount = 0;
    let overdueCount = 0;
    let paidCount = 0;
    let nextBillDue: EnrichedBillItem | null = null;

    for (const b of bills) {
      totalStatementDue += b.statementAmount;
      if (b.minimumAmountDue) totalMinimumDue += b.minimumAmountDue;

      if (b.isPaid) {
        totalPaidThisMonth += b.statementAmount;
        paidCount++;
      } else {
        if (b.status === "overdue") overdueCount++;
        else if (b.status === "due_soon" || b.status === "due_today") dueSoonCount++;
        else upcomingCount++;

        if (!nextBillDue) {
          nextBillDue = b;
        }
      }
    }

    return {
      totalStatementDue: Math.round(totalStatementDue * 100) / 100,
      totalMinimumDue: Math.round(totalMinimumDue * 100) / 100,
      totalPaidThisMonth: Math.round(totalPaidThisMonth * 100) / 100,
      upcomingCount,
      dueSoonCount,
      overdueCount,
      paidCount,
      nextBillDue,
    };
  }

  /**
   * Retrieves notification settings for user or supplies defaults.
   */
  private async resolveNotificationSettings(
    userId: string,
    referenceNow: Date
  ): Promise<BillNotificationSettings> {
    const notifSettings = await this.repository.getBillNotificationSettings(userId);
    if (notifSettings) {
      return notifSettings;
    }
    return {
      id: `default_notif_${userId}`,
      userId,
      enabled: true,
      leadDays: 3,
      notifyOnDueDate: true,
      pushSubscription: null,
      createdAt: referenceNow.toISOString(),
      updatedAt: referenceNow.toISOString(),
    };
  }

  /**
   * Sanitizes a bill for client/FE consumption, ensuring a single resolved due date
   * without exposing internal database override fields.
   */
  private formatBillResponse(bill: Bill): Bill {
    const effectiveDueDate = bill.dueDateOverride || bill.dueDate;
    const cleanBill = { ...bill };
    delete cleanBill.dueDateOverride;
    const statementDate = cleanBill.statementDate || deriveStatementClosingDate(effectiveDueDate);
    return {
      ...cleanBill,
      dueDate: effectiveDueDate,
      isDueDateOverridden: Boolean(bill.dueDateOverride),
      statementDate,
      source: cleanBill.source || (cleanBill.accountId ? "transaction_derived" : "manual"),
      isFinalized: cleanBill.isFinalized ?? (new Date().toISOString().slice(0, 10) >= statementDate),
    };
  }

  /**
   * Toggles the paid status of a bill, persisting derived bills if needed.
   * By default, marks the paid status as explicitly overridden by the user.
   */
  async markBillPaid(
    userId: string,
    billId: string,
    isPaid: boolean,
    paidDate?: string,
    isPaidOverridden: boolean = true,
    paidTransactionIds?: string[]
  ): Promise<Bill> {
    if (!userId || typeof userId !== "string" || !userId.trim()) {
      throw new ValidationError("User ID is required");
    }
    if (!billId || typeof billId !== "string" || !billId.trim()) {
      throw new ValidationError("Bill ID is required");
    }
    if (typeof isPaid !== "boolean") {
      throw new ValidationError("isPaid boolean is required");
    }
    if (paidDate && (typeof paidDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(paidDate))) {
      throw new ValidationError("Invalid paid date format. Expected YYYY-MM-DD");
    }

    let updatedBill: Bill;
    // If it's a derived bill, create a persisted record
    if (billId.startsWith("derived_")) {
      const parts = billId.split("_");
      // Format: derived_{accountId}_{dueDate}
      const dueDate = parts[parts.length - 1];
      const accountId = parts.slice(1, parts.length - 1).join("_");

      const account = await this.repository.getAccount(accountId, userId);
      const statementAmount = account?.current_balance ?? 0;
      const minDue = account ? deriveMinimumPayment(account.type, statementAmount) : 0;

      updatedBill = await this.repository.upsertBill({
        userId,
        accountId: account?.id || null,
        name: account?.official_name || account?.name || "Credit Bill",
        statementAmount,
        minimumAmountDue: minDue,
        dueDate,
        isPaid,
        paidDate: isPaid ? (paidDate || new Date().toISOString().slice(0, 10)) : null,
        isPaidOverridden,
        paidTransactionIds: isPaid ? (paidTransactionIds || []) : [],
        autoPayEnabled: false,
        category: account?.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
      });
    } else {
      updatedBill = await this.repository.markBillPaid(billId, userId, isPaid, paidDate, isPaidOverridden, paidTransactionIds);
    }

    let loadedTransactions: Transaction[] = [];
    if (isPaid && paidTransactionIds && paidTransactionIds.length > 0 && updatedBill.accountId) {
      try {
        const txs = await this.repository.getTransactionsForAccount(updatedBill.accountId);
        loadedTransactions = txs.filter((t) => paidTransactionIds.includes(t.id));
      } catch {
        loadedTransactions = [];
      }
    }

    const resultBill = this.formatBillResponse(updatedBill);

    this.writeThroughBillStatus(
      userId,
      billId,
      isPaid,
      paidDate || null,
      isPaidOverridden,
      paidTransactionIds,
      resultBill,
      loadedTransactions
    );

    return resultBill;
  }

  /**
   * Manually sets or clears a bill's due date override.
   * If a date string is provided, dueDateOverride is set to that date.
   * If null is provided, the override is cleared and the bill reverts to its original dueDate.
   */
  async updateBillDueDate(
    userId: string,
    billId: string,
    dueDateOverride: string | null
  ): Promise<Bill> {
    if (!userId || typeof userId !== "string" || !userId.trim()) {
      throw new ValidationError("User ID is required");
    }
    if (!billId || typeof billId !== "string" || !billId.trim()) {
      throw new ValidationError("Bill ID is required");
    }
    if (
      dueDateOverride !== null &&
      (typeof dueDateOverride !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dueDateOverride))
    ) {
      throw new ValidationError("Invalid due date format. Expected YYYY-MM-DD or null");
    }

    let updatedBill: Bill;

    if (billId.startsWith("derived_")) {
      const parts = billId.split("_");
      // Format: derived_{accountId}_{originalDueDate}
      const originalDueDate = parts[parts.length - 1];
      const accountId = parts.slice(1, parts.length - 1).join("_");

      const account = await this.repository.getAccount(accountId, userId);
      const liabilityDue = account ? getAccountLiabilityAmountDue(account) : null;
      let statementAmount = liabilityDue?.statementAmount ?? account?.current_balance ?? 0;
      let minDue = liabilityDue?.minimumAmountDue ?? (account ? deriveMinimumPayment(account.type, statementAmount) : 0);

      // Check if this derived bill was already matched with payment transactions in this month
      let isPaid = false;
      let paidDate: string | null = null;
      let paidTransactionIds: string[] = [];

      try {
        const txs = await this.repository.getTransactionsForAccount(accountId);
        const originalMonth = originalDueDate.slice(0, 7);
        const paymentTxs = txs.filter((t) => {
          if (!t.date || !t.date.startsWith(originalMonth)) return false;
          return isPaymentTransaction(t, account);
        });
        if (paymentTxs.length > 0) {
          isPaid = true;
          paidDate = paymentTxs[0].date;
          paidTransactionIds = paymentTxs.map((t) => t.id);
          const totalPaid = paymentTxs.reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
          statementAmount = totalPaid;
          minDue = totalPaid;
        }
      } catch {
        // Fall back to default unpaid if transaction lookup fails
      }

      if (!isPaid && statementAmount <= 0) {
        isPaid = true;
        paidDate = dueDateOverride || originalDueDate;
      }

      updatedBill = await this.repository.upsertBill({
        userId,
        accountId: account?.id || null,
        name: account?.official_name || account?.name || "Bill",
        statementAmount,
        minimumAmountDue: minDue,
        dueDate: originalDueDate,
        dueDateOverride,
        isDueDateOverridden: Boolean(dueDateOverride),
        isPaid,
        paidDate,
        isPaidOverridden: false,
        paidTransactionIds,
        autoPayEnabled: false,
        category: account?.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
      });
    } else {
      const existing = await this.repository.getBill(billId, userId);
      if (!existing) {
        throw new NotFoundError("Bill not found");
      }
      updatedBill = await this.repository.updateBillDueDate(billId, userId, dueDateOverride);
    }

    // When updating due date for an account bill, persist the statement closing date and source directly on the bill
    const billAccountId = updatedBill.accountId;
    if (billAccountId) {
      const effectiveDueDate = updatedBill.dueDateOverride || updatedBill.dueDate;
      const statementDate = deriveStatementClosingDate(effectiveDueDate);
      const isStatementFinalized = new Date().toISOString().slice(0, 10) >= statementDate;

      updatedBill = await this.repository.upsertBill({
        id: updatedBill.id,
        userId,
        accountId: billAccountId,
        name: updatedBill.name,
        statementAmount: updatedBill.statementAmount,
        minimumAmountDue: updatedBill.minimumAmountDue ?? null,
        dueDate: updatedBill.dueDate,
        dueDateOverride: updatedBill.dueDateOverride,
        statementDate,
        source: "manual",
        isFinalized: isStatementFinalized,
        isPaid: updatedBill.isPaid,
        paidDate: updatedBill.paidDate,
        isPaidOverridden: updatedBill.isPaidOverridden,
        paidTransactionIds: updatedBill.paidTransactionIds,
        autoPayEnabled: updatedBill.autoPayEnabled,
        category: updatedBill.category,
        notes: updatedBill.notes,
      });
    }

    // Invalidate screen cache for bills so next request gets fresh calendar data
    screenCache.invalidateScreenPrefix(userId, "bills:");

    return this.formatBillResponse(updatedBill);
  }

  /**
   * Creates or updates a bill.
   */
  async upsertBill(userId: string, input: Omit<UpsertBillInput, "userId">): Promise<Bill> {
    if (!userId || typeof userId !== "string" || !userId.trim()) {
      throw new ValidationError("User ID is required");
    }
    if (!input) {
      throw new ValidationError("Bill input is required");
    }
    if (!input.name || typeof input.name !== "string" || !input.name.trim()) {
      throw new ValidationError("Bill name is required");
    }
    if (!input.dueDate || typeof input.dueDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
      throw new ValidationError("Invalid due date format. Expected YYYY-MM-DD");
    }
    if (input.statementAmount === undefined || isNaN(Number(input.statementAmount))) {
      throw new ValidationError("Statement amount is required");
    }
    if (
      input.dueDateOverride !== undefined &&
      input.dueDateOverride !== null &&
      (typeof input.dueDateOverride !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDateOverride))
    ) {
      throw new ValidationError("Invalid due date override format. Expected YYYY-MM-DD or null");
    }

    let id = input.id;
    if (id && id.startsWith("derived_")) {
      id = undefined;
    }
    const isPaidOverridden =
      input.isPaidOverridden !== undefined
        ? input.isPaidOverridden
        : input.isPaid !== undefined;

    const shouldAutoMarkZeroPaid =
      !isPaidOverridden && !input.isPaid && Number(input.statementAmount) <= 0;
    const isPaid = shouldAutoMarkZeroPaid ? true : input.isPaid;
    const paidDate = shouldAutoMarkZeroPaid
      ? (input.paidDate ?? (input.dueDateOverride || input.dueDate))
      : input.paidDate;

    const bill = await this.repository.upsertBill({
      ...input,
      id,
      userId,
      isPaid,
      paidDate,
      isPaidOverridden,
      paidTransactionIds: isPaid ? (input.paidTransactionIds || []) : [],
    });
    screenCache.invalidateScreenPrefix(userId, "bills:");
    return this.formatBillResponse(bill);
  }

  /**
   * Deletes a bill.
   */
  async deleteBill(userId: string, billId: string): Promise<void> {
    if (!userId || typeof userId !== "string" || !userId.trim()) {
      throw new ValidationError("User ID is required");
    }
    if (!billId || typeof billId !== "string" || !billId.trim()) {
      throw new ValidationError("Bill ID is required");
    }
    if (billId.startsWith("derived_")) {
      return; // Derived bills aren't in DB
    }
    await this.repository.deleteBill(billId, userId);
    screenCache.invalidateScreenPrefix(userId, "bills:");
  }

  /**
   * Retrieves notification settings for a user.
   */
  async getNotificationSettings(userId: string): Promise<BillNotificationSettings> {
    const settings = await this.repository.getBillNotificationSettings(userId);
    if (settings) return settings;

    return {
      id: `default_notif_${userId}`,
      userId,
      enabled: true,
      leadDays: 3,
      notifyOnDueDate: true,
      pushSubscription: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Updates notification settings for a user.
   */
  async updateNotificationSettings(
    userId: string,
    settings: Omit<UpsertBillNotificationSettingsInput, "userId">
  ): Promise<BillNotificationSettings> {
    return this.repository.upsertBillNotificationSettings({
      ...settings,
      userId,
    });
  }

  /**
   * Formats a sample/test push notification payload for the user's nearest upcoming bill.
   */
  async getTestNotificationPayload(userId: string): Promise<{
    title: string;
    body: string;
    url: string;
    data: any;
  }> {
    const calendar = await this.getBillsCalendar(userId);
    const nextBill = calendar.summary.nextBillDue || calendar.bills[0];

    if (nextBill) {
      const amountStr = `$${nextBill.statementAmount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
      return {
        title: `🔔 Bill Reminder: ${nextBill.name}`,
        body: `Payment of ${amountStr} is due on ${nextBill.dueDate}. Tap to view your bills calendar.`,
        url: "/bills",
        data: { billId: nextBill.id, dueDate: nextBill.dueDate, amount: nextBill.statementAmount },
      };
    }

    return {
      title: "🔔 Bill Reminder (Test)",
      body: "Chase Sapphire Preferred ($1,842.50) is due in 3 days. Push notifications are active!",
      url: "/bills",
      data: { test: true },
    };
  }

  /**
   * Writes through updated bill payment status across cached bills calendar screens for the user.
   */
  writeThroughBillStatus(
    userId: string,
    billId: string,
    isPaid: boolean,
    paidDate?: string | null,
    isPaidOverridden?: boolean,
    paidTransactionIds?: string[],
    updatedBill?: any,
    loadedTransactions?: Transaction[]
  ): boolean {
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowTime = new Date(`${todayStr}T00:00:00Z`).getTime();

    return screenCache.updateUserScreens(userId, (screenKey, currentData) => {
      if (!screenKey.startsWith("bills:")) return;

      const calendar = currentData as BillsCalendarData;
      if (!calendar || !Array.isArray(calendar.bills)) return;

      let billUpdated = false;
      for (const bill of calendar.bills) {
        const matches =
          bill.id === billId ||
          (updatedBill && bill.id === updatedBill.id) ||
          (updatedBill &&
            bill.accountId &&
            bill.accountId === updatedBill.accountId &&
            bill.dueDate === updatedBill.dueDate) ||
          (billId.startsWith("derived_") && bill.id === billId);

        if (matches) {
          billUpdated = true;

          if (updatedBill?.id) {
            bill.id = updatedBill.id;
          }
          bill.isPaid = isPaid;
          bill.paidDate = isPaid ? (paidDate || todayStr) : null;
          if (isPaidOverridden !== undefined) {
            bill.isPaidOverridden = isPaidOverridden;
          }
          if (isPaidOverridden) {
            bill.isGuessedPaid = false;
          }
          bill.paidTransactionIds = isPaid ? (paidTransactionIds || []) : [];
          if (!isPaid || !paidTransactionIds || paidTransactionIds.length === 0) {
            bill.paidTransactions = [];
          } else if (loadedTransactions && loadedTransactions.length > 0) {
            bill.paidTransactions = loadedTransactions;
          } else if (bill.paidTransactions && Array.isArray(bill.paidTransactions)) {
            bill.paidTransactions = bill.paidTransactions.filter((tx: any) =>
              paidTransactionIds.includes(tx.id)
            );
          }

          if (isPaid) {
            bill.status = "paid";
          } else {
            const isLoan = isLoanBill(bill, null);
            const pastDueDate = isLoan ? bill.dueDate : getBillPastDueDate(bill.dueDate);
            const pastDueTime = new Date(`${pastDueDate}T23:59:59Z`).getTime();
            const diffMs = pastDueTime - nowTime;
            const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24)) - 1;
            bill.daysRemaining = daysRemaining;

            if (todayStr > pastDueDate) {
              bill.status = "overdue";
            } else if (todayStr === pastDueDate) {
              bill.status = "due_today";
            } else if (daysRemaining <= 3 && daysRemaining >= 0) {
              bill.status = "due_soon";
            } else {
              bill.status = "upcoming";
            }
          }
        }
      }

      if (billUpdated) {
        // Recompute summary
        let totalStatementDue = 0;
        let totalMinimumDue = 0;
        let totalPaidThisMonth = 0;
        let upcomingCount = 0;
        let dueSoonCount = 0;
        let overdueCount = 0;
        let paidCount = 0;
        let nextBillDue: EnrichedBillItem | null = null;

        for (const b of calendar.bills) {
          totalStatementDue += b.statementAmount || 0;
          if (b.minimumAmountDue) totalMinimumDue += b.minimumAmountDue;

          if (b.isPaid) {
            totalPaidThisMonth += b.statementAmount || 0;
            paidCount++;
          } else {
            if (b.status === "overdue") overdueCount++;
            else if (b.status === "due_soon" || b.status === "due_today") dueSoonCount++;
            else upcomingCount++;

            if (!nextBillDue) {
              nextBillDue = b;
            }
          }
        }

        calendar.summary = {
          totalStatementDue,
          totalMinimumDue,
          totalPaidThisMonth,
          upcomingCount,
          dueSoonCount,
          overdueCount,
          paidCount,
          nextBillDue,
        };
      }
    });
  }
}

export const billsService = new BillsService();
