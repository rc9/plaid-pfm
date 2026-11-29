import { AccountTypeFilter } from "@/components/AccountCards";

export interface TransactionFocusContext {
  type: "benefit" | "cashflow";
  title: string;
  subtitle?: string;
}

export interface TransactionFilterState {
  selectedAccountType: AccountTypeFilter;
  selectedAccountId: string;
  selectedAccountIds: string[];
  searchQuery: string;
  categoryFilter: string;
  typeFilter: "all" | "expense" | "income";
  sortBy: "date" | "amount" | "name";
  sortOrder: "asc" | "desc";
  startDate?: string;
  endDate?: string;
  transactionIds?: string[];
  focusContext?: TransactionFocusContext;
}

export const DEFAULT_TRANSACTION_FILTERS: TransactionFilterState = {
  selectedAccountType: "all",
  selectedAccountId: "all",
  selectedAccountIds: [],
  searchQuery: "",
  categoryFilter: "all",
  typeFilter: "all",
  sortBy: "date",
  sortOrder: "desc",
  startDate: undefined,
  endDate: undefined,
  transactionIds: undefined,
  focusContext: undefined,
};

/**
 * Builds URLSearchParams for the /api/stats endpoint.
 */
export function buildStatsQueryParams(params: {
  accountId?: string;
  accountType?: string;
  month?: string;
  startDate?: string;
  endDate?: string;
  allTime?: boolean;
}): URLSearchParams {
  const searchParams = new URLSearchParams();
  if (params.accountId && params.accountId !== "all") {
    searchParams.set("accountId", params.accountId);
  }
  if (params.accountType && params.accountType !== "all") {
    searchParams.set("accountType", params.accountType);
  }
  if (params.month) {
    searchParams.set("month", params.month);
  }
  if (params.startDate) {
    searchParams.set("startDate", params.startDate);
  }
  if (params.endDate) {
    searchParams.set("endDate", params.endDate);
  }
  if (params.allTime) {
    searchParams.set("allTime", "true");
  }
  return searchParams;
}

/**
 * Builds URLSearchParams for the /api/transactions endpoint.
 */
export function buildTransactionsQueryParams(params: {
  accountId?: string;
  accountIds?: string[];
  accountType?: string;
  searchQuery?: string;
  categoryFilter?: string;
  typeFilter?: "all" | "expense" | "income";
  sortBy?: "date" | "amount" | "name";
  sortOrder?: "asc" | "desc";
  startDate?: string;
  endDate?: string;
  transactionIds?: string[];
  limit?: number;
}): URLSearchParams {
  const searchParams = new URLSearchParams();
  const normalizedAccountIds = (params.accountIds || []).filter((id) => id && id !== "all");
  if (normalizedAccountIds.length > 0) {
    searchParams.set("accountIds", normalizedAccountIds.join(","));
  } else if (params.accountId && params.accountId !== "all") {
    searchParams.set("accountId", params.accountId);
  }
  if (params.accountType && params.accountType !== "all") {
    searchParams.set("accountType", params.accountType);
  }
  if (params.searchQuery && params.searchQuery.trim()) {
    searchParams.set("search", params.searchQuery.trim());
  }
  if (params.categoryFilter && params.categoryFilter !== "all") {
    searchParams.set("category", params.categoryFilter);
  }
  if (params.typeFilter && params.typeFilter !== "all") {
    searchParams.set("type", params.typeFilter);
  }
  if (params.startDate) {
    searchParams.set("startDate", params.startDate);
  }
  if (params.endDate) {
    searchParams.set("endDate", params.endDate);
  }
  if (params.transactionIds && params.transactionIds.length > 0) {
    searchParams.set("transactionIds", params.transactionIds.join(","));
  }
  if (params.sortBy) {
    searchParams.set("sortBy", params.sortBy);
  }
  if (params.sortOrder) {
    searchParams.set("sortOrder", params.sortOrder);
  }
  if (params.limit !== undefined) {
    searchParams.set("limit", String(params.limit));
  }
  return searchParams;
}

/**
 * Extracts a sorted array of unique category strings from a list of transactions.
 */
export function extractCategories(
  transactions: Array<{ category?: string | null }>
): string[] {
  const categorySet = new Set<string>();
  for (const t of transactions) {
    if (t.category && t.category.trim()) {
      categorySet.add(t.category.trim());
    }
  }
  return Array.from(categorySet).sort();
}

/**
 * Handles selecting an account type: updates account type and resets accountId & categoryFilter to 'all'.
 */
export function applyAccountTypeFilter(
  prev: TransactionFilterState,
  type: AccountTypeFilter
): TransactionFilterState {
  return {
    ...prev,
    selectedAccountType: type,
    selectedAccountId: "all",
    selectedAccountIds: [],
    categoryFilter: "all",
  };
}

/**
 * Handles selecting an account: updates accountId and resets categoryFilter to 'all'.
 */
export function applyAccountFilter(
  prev: TransactionFilterState,
  accountId: string
): TransactionFilterState {
  const normalizedIds = accountId && accountId !== "all" ? [accountId] : [];
  return {
    ...prev,
    selectedAccountId: accountId,
    selectedAccountIds: normalizedIds,
    categoryFilter: "all",
  };
}

/**
 * Handles multi-selecting accounts: updates selectedAccountIds, keeps selectedAccountId in sync,
 * and resets categoryFilter to 'all'.
 */
export function applyAccountsFilter(
  prev: TransactionFilterState,
  accountIds: string[]
): TransactionFilterState {
  const cleaned = Array.from(new Set(accountIds.filter((id) => id && id !== "all")));
  return {
    ...prev,
    selectedAccountIds: cleaned,
    selectedAccountId: cleaned.length === 1 ? cleaned[0] : "all",
    categoryFilter: "all",
  };
}

/**
 * Returns a reset filter state with all default values.
 */
export function resetTransactionFilters(): TransactionFilterState {
  return { ...DEFAULT_TRANSACTION_FILTERS };
}

/**
 * Cleans an account name by converting legal symbols to standard alphabet (e.g. ℠ -> SM),
 * properly spacing attached SM, and filtering down to standard alphabet characters
 * to remove extra ASCII/Unicode symbols like ® or ™.
 */
export function cleanAccountName(str?: string | null): string {
  if (!str) return "";
  return str
    .replace(/℠/g, " SM ")
    .replace(/™/g, " TM ")
    .replace(/([a-zA-Z0-9])SM\b/g, "$1 SM")
    .replace(/[^\w\s\-&/().*]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Resolves the user-facing display name for an account, prioritizing the official name
 * over the generic name when available, and filtering down to standard alphabet characters
 * to remove extra ASCII symbols (e.g. ®, ™).
 */
export function getAccountDisplayName(account?: {
  official_name?: string | null;
  officialName?: string | null;
  name?: string | null;
  accountName?: string | null;
} | null): string {
  if (!account) return "";
  const raw =
    account.official_name?.trim() ||
    account.officialName?.trim() ||
    account.accountName?.trim() ||
    account.name?.trim() ||
    "";
  return cleanAccountName(raw);
}

/**
 * Calculates credit card utilization percentage between 0 and 100.
 * Returns null if the account is not credit or has no positive limit.
 * Clamps negative balances (such as credit card overpayments / negative amounts due) to 0% used.
 */
export function calculateCreditUtilization(account: {
  type?: string | null;
  limit_amount?: number | null;
  current_balance?: number | null;
}): number | null {
  if (account.type !== "credit" || !account.limit_amount || account.limit_amount <= 0) {
    return null;
  }
  const balance = account.current_balance || 0;
  return Math.max(0, Math.min(100, Math.round((balance / account.limit_amount) * 100)));
}

export interface AccountCategorySummary {
  id: AccountTypeFilter;
  title: string;
  subtitle: string;
  description: string;
  viewingLabel: string;
  count: number;
  total: number;
}

const CATEGORY_METADATA: Record<
  AccountTypeFilter,
  Omit<AccountCategorySummary, "id" | "count" | "total">
> = {
  all: {
    title: "All Accounts Combined",
    subtitle: "Total Portfolio Snapshot",
    description: "Net balance across all institutions (assets minus debt)",
    viewingLabel: "Viewing All Transactions",
  },
  depository: {
    title: "Total Cash & Checking Accounts",
    subtitle: "Cash & Checking Snapshot",
    description: "Total balance across cash & checking accounts",
    viewingLabel: "Viewing Cash & Checking",
  },
  investment: {
    title: "Total Investment Accounts",
    subtitle: "Investment Portfolio Snapshot",
    description: "Total balance across investment accounts",
    viewingLabel: "Viewing Investments",
  },
  credit: {
    title: "Total Credit Card Accounts",
    subtitle: "Credit Card Balance Snapshot",
    description: "Total balance across credit card accounts",
    viewingLabel: "Viewing Credit Cards",
  },
  loan: {
    title: "Total Loan & Mortgage Accounts",
    subtitle: "Loans & Mortgages Snapshot",
    description: "Total balance across loan & mortgage accounts",
    viewingLabel: "Viewing Loans & Mortgages",
  },
};

/**
 * Computes and returns cached-friendly summary metadata, counts, and balance totals
 * for every account category filter as well as the overall "all" portfolio summary.
 */
export function computeAccountCategorySummaries(
  accounts: Array<{ type?: string | null; current_balance?: number | null }>
): Record<AccountTypeFilter, AccountCategorySummary> {
  const counts: Record<AccountTypeFilter, number> = {
    all: accounts.length,
    depository: 0,
    investment: 0,
    credit: 0,
    loan: 0,
  };

  const totals: Record<AccountTypeFilter, number> = {
    all: 0,
    depository: 0,
    investment: 0,
    credit: 0,
    loan: 0,
  };

  for (const account of accounts) {
    const balance = account.current_balance || 0;
    const type = account.type;
    if (type === "depository" || type === "investment" || type === "credit" || type === "loan") {
      counts[type] += 1;
      totals[type] += balance;
    }
  }

  // Overall "All Accounts Combined" card displays net portfolio balance (assets minus debt).
  totals.all = totals.depository + totals.investment - totals.credit - totals.loan;

  return {
    all: { id: "all", ...CATEGORY_METADATA.all, count: counts.all, total: totals.all },
    depository: { id: "depository", ...CATEGORY_METADATA.depository, count: counts.depository, total: totals.depository },
    investment: { id: "investment", ...CATEGORY_METADATA.investment, count: counts.investment, total: totals.investment },
    credit: { id: "credit", ...CATEGORY_METADATA.credit, count: counts.credit, total: totals.credit },
    loan: { id: "loan", ...CATEGORY_METADATA.loan, count: counts.loan, total: totals.loan },
  };
}

