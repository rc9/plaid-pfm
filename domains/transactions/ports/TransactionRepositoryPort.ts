import type {
  Transaction,
  TransactionFilters,
  TransactionStatsFilters,
  FinancialStats,
  CashflowBreakdownFilters,
  CashflowBreakdownData,
} from "../models/Transaction";

export interface TransactionRepositoryPort {
  getTransactions(filters: TransactionFilters): Promise<{ transactions: Transaction[]; total: number }>;
  getTransactionStats(filters: TransactionStatsFilters): Promise<FinancialStats>;
  getCashflowBreakdown(filters: CashflowBreakdownFilters): Promise<CashflowBreakdownData>;
  upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void>;
  deleteTransactions(transactionIds: string[]): Promise<void>;
}
