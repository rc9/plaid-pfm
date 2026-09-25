export interface PlaidLink {
  id: string;
  access_token: string;
  item_id: string;
  institution_id: string | null;
  institution_name: string | null;
  sync_cursor: string | null;
  status: string;
  client_id?: string | null;
  created_at: string;
  updated_at: string;
}

// Deprecated alias for backwards compatibility
export type PlaidItem = PlaidLink;

export interface Account {
  id: string;
  item_id: string;
  name: string;
  official_name: string | null;
  mask: string | null;
  type: string; // 'credit', 'depository', 'loan', 'investment', etc.
  subtype: string | null; // 'credit card', 'checking', 'savings', 'mortgage', 'student', '401k', 'brokerage', etc.
  current_balance: number;
  available_balance: number | null;
  limit_amount: number | null;
  iso_currency_code: string | null;
  color_gradient: string | null; // gradient preset for UI card
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  account_id: string;
  account_name?: string;
  account_mask?: string | null;
  institution_name?: string | null;
  amount: number; // Plaid standard: positive is money spent, negative is money received/credit
  date: string; // YYYY-MM-DD
  authorized_date: string | null;
  name: string;
  merchant_name: string | null;
  category: string | null;
  category_detailed: string | null;
  pending: boolean;
  payment_channel: string | null;
  iso_currency_code: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionFilters {
  accountId?: string;
  accountType?: string;
  itemIds?: string[];
  linkIds?: string[];
  search?: string;
  category?: string;
  type?: 'all' | 'expense' | 'income';
  startDate?: string;
  endDate?: string;
  sortBy?: 'date' | 'amount' | 'name';
  sortOrder?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface CategorySummary {
  category: string;
  amount: number;
  percentage: number;
  count: number;
}

export interface AccountSummary {
  accountId: string;
  accountName: string;
  type: string;
  subtype: string | null;
  mask: string | null;
  currentBalance: number;
  limitAmount: number | null;
  totalSpend: number;
  colorGradient: string;
}

export interface FinancialStats {
  // Complete Balance Sheet
  netWorth: number;
  totalAssets: number;
  totalLiabilities: number;

  // Asset Breakdown
  cashAssets: number; // depository (checking, savings)
  investmentAssets: number; // investment (brokerage, 401k, IRA, crypto)

  // Debt & Liability Breakdown
  creditDebt: number; // credit cards
  mortgageDebt: number; // mortgage loans
  otherDebt: number; // student loans, auto loans, personal loans

  // Monthly Cash Flow
  totalSpend: number;
  totalIncome: number;
  netCashflow: number;

  // Backward-compatible aliases
  totalCreditDebt: number;
  totalLiquidAssets: number;

  categories: CategorySummary[];
  accounts: AccountSummary[];
}

export interface DatabaseAdapter {
  init(): Promise<void>;
  
  // Plaid Links
  getPlaidLinks(): Promise<PlaidLink[]>;
  getPlaidLink(id: string): Promise<PlaidLink | null>;
  savePlaidLink(link: Omit<PlaidLink, 'created_at' | 'updated_at'>): Promise<PlaidLink>;
  updatePlaidLinkCursor(linkId: string, cursor: string): Promise<void>;
  deletePlaidLink(id: string): Promise<void>;

  // Backwards compatibility aliases for PlaidItem
  getPlaidItems?(): Promise<PlaidLink[]>;
  getPlaidItem?(id: string): Promise<PlaidLink | null>;
  savePlaidItem?(item: Omit<PlaidLink, 'created_at' | 'updated_at'>): Promise<PlaidLink>;
  updatePlaidItemCursor?(itemId: string, cursor: string): Promise<void>;
  deletePlaidItem?(id: string): Promise<void>;
  
  // Accounts
  getAccounts(itemId?: string): Promise<Account[]>;
  getAccount(id: string): Promise<Account | null>;
  saveAccounts(accounts: Omit<Account, 'created_at' | 'updated_at'>[]): Promise<void>;
  
  // Transactions
  getTransactions(filters?: TransactionFilters): Promise<{ transactions: Transaction[]; total: number }>;
  getTransactionStats(filters?: { accountId?: string; accountType?: string; startDate?: string; endDate?: string }): Promise<FinancialStats>;
  upsertTransactions(transactions: Omit<Transaction, 'created_at' | 'updated_at'>[]): Promise<void>;
  deleteTransactions(transactionIds: string[]): Promise<void>;
}
