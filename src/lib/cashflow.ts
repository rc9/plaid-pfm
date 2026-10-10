/**
 * Cashflow Heuristic and Classification Engine.
 *
 * Implements robust heuristics to accurately calculate real cashflow:
 * 1. Exclude inter-account & intra-bank transfers (e.g. "Internet transfer from Spending account", "ONLINE TRANSFER TO ALLY BANK CHK").
 * 2. Exclude credit card bill payments & loan/mortgage pay-downs (e.g. "AUTOMATIC PAYMENT - THANK", "AUTOPAY PAYMENT - THANK YOU").
 * 3. Whitelist Venmo and P2P transfers as real cashflow (income/inflow when received, spend/outflow when sent).
 * 4. Whitelist Checks as real cashflow both in and out.
 * 5. Whitelist Brokerage activity ("Increase from Brokerage activity", dividends, yield) as real cashflow.
 */

export type CashflowType = "inflow" | "outflow" | "excluded";

export interface CashflowTransactionLike {
  id?: string;
  name?: string | null;
  merchantName?: string | null;
  amount: number; // Plaid standard: positive is money spent/outflow, negative is money received/credit/inflow
  category?: string | null;
  categoryDetailed?: string | null;
  paymentChannel?: string | null;
  accountId?: string;
  account?: {
    id?: string;
    type?: string | null;
    subtype?: string | null;
    name?: string | null;
    officialName?: string | null;
  } | null;
}

// ---------------------------------------------------------------------------
// 1. Whitelist Patterns & Helpers (Always Cashflow)
// ---------------------------------------------------------------------------

const P2P_NAME_PATTERN = /\b(?:venmo|zelle|cash\s*app|cashapp|paypal)\b/i;
const P2P_CATEGORY_PATTERN = /\b(?:peer_to_peer|p2p|personal_transfer)\b/i;

export function isVenmoOrP2P(tx: CashflowTransactionLike): boolean {
  const name = (tx.name || "").toLowerCase();
  const merchant = (tx.merchantName || "").toLowerCase();
  const categoryDetailed = (tx.categoryDetailed || "").toLowerCase();
  const category = (tx.category || "").toLowerCase();

  return (
    P2P_NAME_PATTERN.test(name) ||
    P2P_NAME_PATTERN.test(merchant) ||
    P2P_CATEGORY_PATTERN.test(categoryDetailed) ||
    P2P_CATEGORY_PATTERN.test(category)
  );
}

const CHECK_NAME_PATTERN =
  /\b(?:check\s*(?:deposit|payment|paid|draft|order|#\s*\d+|\d{3,})|chk\s*(?:deposit|payment|paid|#\s*\d+|\d{3,})|deposit\s+check|mobile\s+(?:check\s+)?deposit|remote\s+deposit|draft\s+check)\b/i;

const CHECKING_ACCOUNT_ABBR_PATTERN =
  /\b(?:bank|ally|chase|bofa|citi|wells|fargo|capital\s*one|pnc|td|usaa|truist|spending|checking|acct|account)\s+chk\b/i;

export function isCheck(tx: CashflowTransactionLike): boolean {
  const name = tx.name || "";
  const merchant = tx.merchantName || "";
  const categoryDetailed = (tx.categoryDetailed || "").toLowerCase();
  const channel = (tx.paymentChannel || "").toLowerCase();

  if (channel === "check" || categoryDetailed.includes("check")) {
    return true;
  }

  // Guard against bank checking account abbreviations like "ALLY BANK CHK"
  if (CHECKING_ACCOUNT_ABBR_PATTERN.test(name) || CHECKING_ACCOUNT_ABBR_PATTERN.test(merchant)) {
    return false;
  }

  if (CHECK_NAME_PATTERN.test(name) || CHECK_NAME_PATTERN.test(merchant)) {
    return true;
  }

  if (/\bcheck\s*#?\d+\b/i.test(name)) {
    return true;
  }

  return false;
}

const BROKERAGE_INCREASE_PATTERN =
  /\b(?:increase\s+from\s+brokerage(?:\s+activity)?|brokerage\s+activity)\b/i;

const DIVIDEND_INTEREST_PATTERN =
  /\b(?:dividend|interest(?:\s+(?:earned|income|payment))?|yield|cash\s+sweep|capital\s+gain|securities\s+margin|distribution)\b/i;

export function isBrokerageOrInvestmentActivity(tx: CashflowTransactionLike): boolean {
  const name = tx.name || "";
  const merchant = tx.merchantName || "";
  const category = (tx.category || "").toLowerCase();
  const categoryDetailed = (tx.categoryDetailed || "").toLowerCase();

  if (
    BROKERAGE_INCREASE_PATTERN.test(name) ||
    BROKERAGE_INCREASE_PATTERN.test(merchant)
  ) {
    return true;
  }

  if (
    DIVIDEND_INTEREST_PATTERN.test(name) ||
    DIVIDEND_INTEREST_PATTERN.test(merchant)
  ) {
    return true;
  }

  if (
    category.includes("dividend") ||
    categoryDetailed.includes("dividend") ||
    categoryDetailed.includes("interest_earned") ||
    category.includes("interest income")
  ) {
    return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// 2. Exclusion Patterns & Helpers (Transfers, Debt Paydowns)
// ---------------------------------------------------------------------------

const CC_PAYMENT_KEYWORDS =
  /\b(?:autopay|auto-pay|automatic\s+payment|payment\s*-\s*thank(?:\s*you)?|payment\s+thank\s+you|thank\s+you\s+for\s+your\s+payment|credit\s*card\s+(?:epay|payment|autopay)|card\s+payment|epay(?:\s+to|\s+payment)?|e-payment|online\s+payment\s*-\s*thank|mobile\s+payment\s*-\s*thank|payment\s+received\s*-\s*thank|payment\s+received|bill\s+payment|loan\s+payment)\b/i;

const LOAN_OR_CC_CATEGORIES = [
  "loan_payments_credit_card_payment",
  "loan_payments",
];

export function isCreditCardOrLoanPayment(tx: CashflowTransactionLike): boolean {
  const name = tx.name || "";
  const merchant = tx.merchantName || "";
  const categoryDetailed = (tx.categoryDetailed || "").toLowerCase();
  const category = (tx.category || "").toLowerCase();
  const accType = (tx.account?.type || "").toLowerCase();

  // On a credit or loan account: any credit/payment into the account (negative amount)
  // is paying down the bill/balance, UNLESS it's clearly a merchant refund.
  if (accType === "credit" || accType === "loan") {
    if (tx.amount < 0) {
      if (
        CC_PAYMENT_KEYWORDS.test(name) ||
        CC_PAYMENT_KEYWORDS.test(merchant) ||
        LOAN_OR_CC_CATEGORIES.some((c) => categoryDetailed.includes(c) || category.includes(c))
      ) {
        return true;
      }

      // Check if it's a retailer merchant refund (e.g. Amazon, Target, Nordstrom)
      const isRetailMerchantRefund =
        Boolean(tx.merchantName) &&
        !/\b(?:bank|chase|citi|amex|capital\s*one|discover|barclays|wells|synchrony|card|payment|loan|mortgage)\b/i.test(tx.merchantName || "") &&
        !CC_PAYMENT_KEYWORDS.test(name);

      if (!isRetailMerchantRefund) {
        // Any non-merchant refund credit on a credit card or loan is a debt payment/credit
        return true;
      }
    }
  }

  // On checking/depository accounts paying a credit card bill or loan debt:
  if (
    CC_PAYMENT_KEYWORDS.test(name) ||
    CC_PAYMENT_KEYWORDS.test(merchant) ||
    LOAN_OR_CC_CATEGORIES.some((c) => categoryDetailed.includes(c))
  ) {
    return true;
  }

  return false;
}

const DIRECTIONAL_TRANSFER_PATTERN =
  /\b(?:transfer|xfer)\s+(?:to|from|between|into|out\s+of)\b/i;

const QUALIFIED_TRANSFER_PATTERN =
  /\b(?:online|internet|mobile|internal|account|acct|funds|wire|ach|external|bank|instant|scheduled|recurring|automatic)\s+(?:transfer|xfer)\b/i;

const BANK_OR_ACCOUNT_TRANSFER_PATTERN =
  /\b(?:transfer|xfer)\s+.*(?:chk|check|checking|sav|savings|cd|bank|spending|share)\b/i;

const REVERSE_BANK_TRANSFER_PATTERN =
  /\b(?:chk|checking|sav|savings|spending)\s+(?:to|from)?\s*(?:transfer|xfer)\b/i;

// Protect travel / transit false positives like "Airport Transfer Shuttle", "Transfer Tours"
const TRAVEL_TRANSIT_GUARD =
  /\b(?:shuttle|tour|tours|transit|taxi|rideshare|bus|flight|airline|airport|hotel|lodging)\b/i;

const TRANSFER_CATEGORIES = [
  "transfer_in_account_transfer",
  "transfer_out_account_transfer",
  "transfer_in_internal_account_transfer",
  "transfer_out_internal_account_transfer",
  "transfer_in_ach",
  "transfer_out_ach",
  "transfer_in_wire",
  "transfer_out_wire",
  "transfer_in_savings",
  "transfer_out_savings",
  "transfer_in_other_transfer",
  "transfer_out_other_transfer",
];

export function isAccountTransfer(tx: CashflowTransactionLike): boolean {
  const name = tx.name || "";
  const merchant = tx.merchantName || "";
  const categoryDetailed = (tx.categoryDetailed || "").toLowerCase();
  const category = (tx.category || "").toLowerCase();

  // Safeguard travel & transit purchases
  if (TRAVEL_TRANSIT_GUARD.test(name) || TRAVEL_TRANSIT_GUARD.test(merchant)) {
    return false;
  }

  if (
    DIRECTIONAL_TRANSFER_PATTERN.test(name) ||
    DIRECTIONAL_TRANSFER_PATTERN.test(merchant) ||
    QUALIFIED_TRANSFER_PATTERN.test(name) ||
    QUALIFIED_TRANSFER_PATTERN.test(merchant) ||
    BANK_OR_ACCOUNT_TRANSFER_PATTERN.test(name) ||
    BANK_OR_ACCOUNT_TRANSFER_PATTERN.test(merchant) ||
    REVERSE_BANK_TRANSFER_PATTERN.test(name) ||
    REVERSE_BANK_TRANSFER_PATTERN.test(merchant)
  ) {
    return true;
  }

  if (
    TRANSFER_CATEGORIES.some(
      (c) => categoryDetailed.includes(c) || category.includes(c)
    )
  ) {
    return true;
  }

  // Generic "transfer" category with transfer in name
  if (category === "transfer" && /\b(?:transfer|xfer)\b/i.test(name)) {
    return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// 3. Main Classifier Function
// ---------------------------------------------------------------------------

/**
 * Classifies a transaction for cashflow analysis into:
 * - "inflow": Real cash arriving into the user's financial ecosystem (income, yield, checks, Venmo).
 * - "outflow": Real cash leaving the user's financial ecosystem (living expenses, check payments, shopping).
 * - "excluded": Transfers between user accounts, debt paydowns, credit card bill payments, or $0 txs.
 */
export function classifyCashflowTransaction(tx: CashflowTransactionLike): CashflowType {
  // 1. Zero amount is never cashflow
  if (Math.abs(tx.amount) < 0.005) {
    return "excluded";
  }

  // 2. Whitelist exceptions: Venmo & P2P, Checks, Brokerage Activity
  // These take precedence over generic transfer patterns.
  if (isVenmoOrP2P(tx)) {
    return tx.amount < 0 ? "inflow" : "outflow";
  }

  if (isCheck(tx)) {
    return tx.amount < 0 ? "inflow" : "outflow";
  }

  if (isBrokerageOrInvestmentActivity(tx)) {
    return tx.amount < 0 ? "inflow" : "outflow";
  }

  // 3. Exclusions: Credit card payments, loan paydowns, and account transfers
  if (isCreditCardOrLoanPayment(tx)) {
    return "excluded";
  }

  if (isAccountTransfer(tx)) {
    return "excluded";
  }

  // 4. Default: real transaction
  // Plaid convention: positive amount is money spent/outflow, negative amount is money received/inflow
  return tx.amount > 0 ? "outflow" : "inflow";
}

export function isCashflowTransaction(tx: CashflowTransactionLike): boolean {
  return classifyCashflowTransaction(tx) !== "excluded";
}

export function isCashflowInflow(tx: CashflowTransactionLike): boolean {
  return classifyCashflowTransaction(tx) === "inflow";
}

export function isCashflowOutflow(tx: CashflowTransactionLike): boolean {
  return classifyCashflowTransaction(tx) === "outflow";
}
