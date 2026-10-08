import {
  DatabaseAdapter,
  TransactionFilters,
  TransactionStatsFilters,
  CashflowBreakdownFilters,
  FinancialStats,
  CashflowBreakdownData,
  Transaction,
} from "@/lib/db/types";
import { db as defaultDb } from "@/lib/db";

export class TransactionsService {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  /**
   * Retrieves a paginated and filtered list of transactions for a user.
   */
  async getTransactions(filters: TransactionFilters): Promise<{
    transactions: Transaction[];
    total: number;
  }> {
    return this.db.getTransactions(filters);
  }

  /**
   * Calculates financial overview statistics (income, expenses, net, category breakdown).
   */
  async getStats(filters: TransactionStatsFilters): Promise<FinancialStats> {
    return this.db.getTransactionStats(filters);
  }

  /**
   * Calculates detailed monthly or yearly cashflow breakdown.
   */
  async getCashflowBreakdown(filters: CashflowBreakdownFilters): Promise<CashflowBreakdownData> {
    return this.db.getCashflowBreakdown(filters);
  }
}

export const transactionsService = new TransactionsService();
