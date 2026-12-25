
import { BenefitStatus } from "@/lib/benefits/constants";

export interface PlaidLink {
  id: string;
  access_token: string;
  item_id: string;
  institution_id: string | null;
  institution_name: string | null;
  sync_cursor: string | null;
  status: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}


export interface Account {
  id: string;
  plaid_account_id: string;
  user_id: string;
  item_id: string | null;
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
  next_payment_due_date?: string | null;
  next_payment_amount?: number | null;
  last_payment_amount?: number | null;
  last_payment_date?: string | null;
  minimum_payment_amount?: number | null;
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
  high_level_category?: string;
  icon?: string;
  pending: boolean;
  payment_channel: string | null;
  iso_currency_code: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionFilters {
  userId: string;
  accountId?: string;
  accountIds?: string[];
  accountType?: string;
  linkIds?: string[];
  search?: string;
  category?: string;
  type?: 'all' | 'expense' | 'income';
  startDate?: string;
  endDate?: string;
  transactionIds?: string[];
  sortBy?: 'date' | 'amount' | 'name';
  sortOrder?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface TransactionStatsFilters {
  userId: string;
  accountId?: string;
  accountIds?: string[];
  accountType?: string;
  startDate?: string;
  endDate?: string;
  month?: string; // "YYYY-MM"
  allTime?: boolean;
}

export interface CategorySummary {
  category: string;
  amount: number;
  percentage: number;
  count: number;
  highLevelCategory?: string;
  icon?: string;
}

export interface AccountSummary {
  accountId: string;
  accountName: string;
  officialName?: string | null;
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
  period?: string; // "YYYY-MM" or "all"
  periodLabel?: string; // e.g. "October 2026"

  categories: CategorySummary[];
  incomeCategories?: CategorySummary[];
  accounts: AccountSummary[];
}

export interface MonthComparisonItem {
  month: string; // "YYYY-MM" or "YYYY"
  label: string; // "Sep" or "2026"
  fullLabel: string; // "Sep 2026" or "Year 2026"
  year: number; // 2026
  monthNum?: number; // 1-12
  inflow: number;
  outflow: number;
  net: number;
  savingsRate: number;
  txCount: number;
}

export interface SubcategoryItem {
  name: string;
  amount: number;
  percentage: number;
  count: number;
  highLevelCategory?: string;
  icon?: string;
}

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  percentage: number;
  count: number;
  highLevelCategory?: string;
  icon?: string;
  subcategories: SubcategoryItem[];
}

export interface CashflowBreakdownFilters {
  userId: string;
  timeframe?: "monthly" | "yearly";
  month?: string; // "YYYY-MM"
  year?: string; // "YYYY"
  accountId?: string;
  accountIds?: string[];
  category?: string;
  categories?: string[];
}

export interface CashflowBreakdownPeriodData {
  selectedPeriod: string; // "2026-09" | "2026"
  periodLabel: string; // "September 2026" | "2026 Year-to-Date"
  inflow: number;
  outflow: number;
  net: number;
  savingsRate: number;
  categoryShareOfTotal?: number; // % of total spend in period
  monthlyAverageOutflow?: number; // for yearly
  yoyPaceChangePercent?: number | null; // vs prior year
  topOutflows: CategoryBreakdownItem[];
  topInflows: CategoryBreakdownItem[];
}

export interface CashflowBreakdownData {
  timeframe: "monthly" | "yearly";
  selectedPeriod: string; // "2026-09" | "2026"
  periodLabel: string; // "September 2026" | "2026 Year-to-Date"
  availableMonths: string[]; // ["2026-09", "2026-08", ...]
  availableYears: string[]; // ["2026", "2025", ...]
  
  // High-level cashflow
  inflow: number;
  outflow: number;
  net: number;
  savingsRate: number;
  
  // Contextual metrics for filtered category, account, or yearly view
  isCategoryFiltered: boolean;
  filteredCategoryName?: string;
  filteredCategories?: string[];
  isAccountFiltered?: boolean;
  filteredAccountName?: string;
  filteredAccountIds?: string[];
  categoryShareOfTotal?: number; // % of total spend in period
  monthlyAverageOutflow?: number; // for yearly
  yoyPaceChangePercent?: number | null; // vs prior year
  
  // Horizontal comparison track
  comparisonMonths: MonthComparisonItem[];
  
  // Categorical breakdowns
  topOutflows: CategoryBreakdownItem[];
  topInflows: CategoryBreakdownItem[];

  // Optional precomputed breakdowns keyed by period ("YYYY-MM" or "YYYY") for the comparison window
  periodBreakdowns?: Record<string, CashflowBreakdownPeriodData>;
  
  // Filter metadata
  accounts: {
    id: string;
    name: string;
    official_name?: string | null;
    mask: string | null;
    type: string;
    currentBalance: number;
  }[];
  allCategories: string[];
  categoriesMeta?: Record<string, { highLevelCategory: string; icon: string }>;
}

export interface DatabaseAdapter {
  init(): Promise<void>;
  
  // Plaid Links
  getPlaidLinks(userId: string): Promise<PlaidLink[]>;
  getPlaidLink(id: string, userId: string): Promise<PlaidLink | null>;
  savePlaidLink(link: Omit<PlaidLink, 'created_at' | 'updated_at'>): Promise<PlaidLink>;
  updatePlaidLinkCursor(linkId: string, cursor: string): Promise<void>;
  updatePlaidLinkStatus(linkId: string, status: string): Promise<void>;
  deletePlaidLink(id: string, userId: string): Promise<void>;
  
  // Accounts
  getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]>;
  getAccount(id: string, userId: string): Promise<Account | null>;
  saveAccounts(accounts: Omit<Account, 'created_at' | 'updated_at'>[]): Promise<void>;
  updateAccountName(id: string, userId: string, name: string): Promise<Account>;
  
  // Transactions
  getTransactions(filters: TransactionFilters): Promise<{ transactions: Transaction[]; total: number }>;
  getTransactionStats(filters: TransactionStatsFilters): Promise<FinancialStats>;
  getCashflowBreakdown(filters: CashflowBreakdownFilters): Promise<CashflowBreakdownData>;
  upsertTransactions(transactions: Omit<Transaction, 'created_at' | 'updated_at'>[]): Promise<void>;
  deleteTransactions(transactionIds: string[]): Promise<void>;

  // Users
  getUserById(id: string): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User>;

  // User Authentications
  getUserAuthentication(userId: string, provider: string): Promise<UserAuthenticationRecord | null>;
  getUserAuthenticationByProviderId(provider: string, providerUserId: string): Promise<(UserAuthenticationRecord & { user: User }) | null>;
  upsertUserAuthentication(auth: UpsertUserAuthenticationInput): Promise<UserAuthenticationRecord>;
  createUserWithAuthentication(input: {
    email: string;
    name?: string | null;
    image?: string | null;
    provider: string;
    providerUserId?: string | null;
    passwordHash?: string | null;
    passwordSalt?: string | null;
  }): Promise<{ user: User; authentication: UserAuthenticationRecord }>;
  deleteUserAuthentication(userId: string, provider: string): Promise<void>;

  // Passkeys
  getPasskeysByUserId(userId: string): Promise<PasskeyCredential[]>;
  getPasskeyById(id: string): Promise<PasskeyCredential | null>;
  savePasskey(passkey: Omit<PasskeyCredential, 'created_at' | 'last_used_at'> & { created_at?: string; last_used_at?: string }): Promise<void>;
  updatePasskeyCounter(id: string, counter: number): Promise<void>;
  deletePasskey(id: string, userId: string): Promise<void>;

  // Sessions
  createSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session>;
  getSessionByToken(token: string): Promise<(Session & { user: User }) | null>;
  deleteSession(token: string): Promise<void>;
  deleteUserSessions(userId: string): Promise<void>;

  // Account Benefit States
  getAccountBenefitStates(accountId: string): Promise<AccountBenefitStateRecord[]>;
  getAccountBenefitStatesByUser(userId: string): Promise<AccountBenefitStateRecord[]>;
  getAccountBenefitState(accountId: string, benefitId: string): Promise<AccountBenefitStateRecord | null>;
  upsertAccountBenefitState(state: UpsertAccountBenefitStateInput): Promise<AccountBenefitStateRecord>;
  deleteAccountBenefitStates(accountId: string): Promise<void>;

  // Account Benefit Period Snapshots
  getBenefitPeriodSnapshots(accountId: string): Promise<AccountBenefitPeriodSnapshotRecord[]>;
  getBenefitPeriodSnapshotsByUser(userId: string): Promise<AccountBenefitPeriodSnapshotRecord[]>;
  saveBenefitPeriodSnapshots(snapshots: UpsertAccountBenefitPeriodSnapshotInput[]): Promise<void>;
  deleteBenefitPeriodSnapshots(accountId: string): Promise<void>;

  // Account Transactions
  getTransactionsForAccount(accountId: string, options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }): Promise<Transaction[]>;
  getLatestTransactionForAccount(accountId: string): Promise<Transaction | null>;
  getEarliestTransactionForAccount(accountId: string): Promise<Transaction | null>;

  // Bills
  getBills(userId: string, month?: string): Promise<Bill[]>;
  getBill(id: string, userId: string): Promise<Bill | null>;
  upsertBill(bill: UpsertBillInput): Promise<Bill>;
  markBillPaid(id: string, userId: string, isPaid: boolean, paidDate?: string, isPaidOverridden?: boolean, paidTransactionIds?: string[]): Promise<Bill>;
  updateBillDueDate(id: string, userId: string, dueDateOverride: string | null): Promise<Bill>;
  deleteBill(id: string, userId: string): Promise<void>;

  // Statements
  getStatements(userId: string, month?: string): Promise<Statement[]>;
  getStatement(accountId: string, dueDate: string): Promise<Statement | null>;
  upsertStatement(statement: UpsertStatementInput): Promise<Statement>;

  // Bill Notification Settings
  getBillNotificationSettings(userId: string): Promise<BillNotificationSettings | null>;
  upsertBillNotificationSettings(settings: UpsertBillNotificationSettingsInput): Promise<BillNotificationSettings>;
}

export { BenefitStatus };

export interface AccountBenefitStateRecord {
  id: string;
  account_id: string;
  benefit_id: string;
  period_start: string;
  period_end: string;
  spent_amount: number;
  status?: BenefitStatus | null;
  last_transaction_date_applied: string | null;
  updated_at: string;
}

export interface UpsertAccountBenefitStateInput {
  account_id: string;
  benefit_id: string;
  period_start: Date | string;
  period_end: Date | string;
  spent_amount: number;
  status?: BenefitStatus | null;
  last_transaction_date_applied?: string | null;
}

export interface AccountBenefitPeriodSnapshotRecord {
  id: string;
  account_id: string;
  benefit_id: string;
  period_label: string;
  period_start: string;
  period_end: string;
  spent_amount: number;
  status: BenefitStatus;
  last_transaction_date_applied: string | null;
  matching_transaction_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface UpsertAccountBenefitPeriodSnapshotInput {
  account_id: string;
  benefit_id: string;
  period_label: string;
  period_start: Date | string;
  period_end: Date | string;
  spent_amount: number;
  status?: BenefitStatus | null;
  last_transaction_date_applied?: string | null;
  matching_transaction_ids?: string[];
}

export interface User {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserAuthenticationRecord {
  id: string;
  user_id: string;
  provider: string;
  provider_user_id: string | null;
  password_hash: string | null;
  password_salt: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertUserAuthenticationInput {
  userId: string;
  provider: string;
  providerUserId?: string | null;
  passwordHash?: string | null;
  passwordSalt?: string | null;
}

export interface PasskeyCredential {
  id: string; // Base64URL string ID
  user_id: string;
  public_key: string; // Base64URL string
  counter: number;
  device_type?: string | null;
  backed_up: boolean;
  transports?: string | null; // JSON string of AuthenticatorTransportFuture[]
  aaguid?: string | null;
  name?: string | null;
  created_at: string;
  last_used_at: string;
}

export interface Session {
  id: string;
  user_id: string;
  token: string;
  expires_at: string;
  created_at: string;
  user_agent?: string | null;
}

export interface Bill {
  id: string;
  userId: string;
  accountId: string | null;
  name: string;
  statementAmount: number;
  minimumAmountDue: number | null;
  dueDate: string; // "YYYY-MM-DD"
  dueDateOverride?: string | null; // "YYYY-MM-DD" or null when no override
  isDueDateOverridden?: boolean; // Convenience flag: Boolean(dueDateOverride)
  isPaid: boolean;
  paidDate: string | null;
  isPaidOverridden?: boolean;
  paidTransactionIds?: string[];
  autoPayEnabled: boolean;
  category: string | null;
  notes: string | null;
  statementDate?: string | null;
  source?: string | null;
  isFinalized?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertBillInput {
  id?: string;
  userId: string;
  accountId?: string | null;
  name: string;
  statementAmount: number;
  minimumAmountDue?: number | null;
  dueDate: string; // "YYYY-MM-DD"
  dueDateOverride?: string | null; // "YYYY-MM-DD" or null when no override
  isDueDateOverridden?: boolean;
  isPaid?: boolean;
  paidDate?: string | null;
  isPaidOverridden?: boolean;
  paidTransactionIds?: string[];
  autoPayEnabled?: boolean;
  category?: string | null;
  notes?: string | null;
  statementDate?: string | null;
  source?: string | null;
  isFinalized?: boolean;
}

export interface BillNotificationSettings {
  id: string;
  userId: string;
  enabled: boolean;
  leadDays: number;
  notifyOnDueDate: boolean;
  pushSubscription: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Statement {
  id: string;
  userId: string;
  accountId: string;
  statementDate: string; // "YYYY-MM-DD"
  dueDate: string;       // "YYYY-MM-DD"
  statementAmount: number;
  minimumDue: number | null;
  isFinalized: boolean;
  source: string; // "plaid_liability" | "transaction_derived" | "manual"
  createdAt: string;
  updatedAt: string;
}

export interface UpsertStatementInput {
  id?: string;
  userId: string;
  accountId: string;
  statementDate: string;
  dueDate: string;
  statementAmount: number;
  minimumDue?: number | null;
  isFinalized?: boolean;
  source?: string;
}

export interface UpsertBillNotificationSettingsInput {
  userId: string;
  enabled?: boolean;
  leadDays?: number;
  notifyOnDueDate?: boolean;
  pushSubscription?: string | null;
}
