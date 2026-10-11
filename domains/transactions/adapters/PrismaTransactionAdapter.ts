import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { TransactionRepositoryPort } from "../ports/TransactionRepositoryPort";
import type {
  Transaction,
  TransactionFilters,
  TransactionStatsFilters,
  FinancialStats,
  CashflowBreakdownFilters,
  CashflowBreakdownData,
} from "../models/Transaction";

export class PrismaTransactionAdapter implements TransactionRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async getTransactions(filters: TransactionFilters): Promise<{ transactions: Transaction[]; total: number }> {
    return this.db.getTransactions(filters);
  }

  async getTransactionStats(filters: TransactionStatsFilters): Promise<FinancialStats> {
    return this.db.getTransactionStats(filters);
  }

  async getCashflowBreakdown(filters: CashflowBreakdownFilters): Promise<CashflowBreakdownData> {
    return this.db.getCashflowBreakdown(filters);
  }

  async upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void> {
    return this.db.upsertTransactions(transactions);
  }

  async deleteTransactions(transactionIds: string[]): Promise<void> {
    return this.db.deleteTransactions(transactionIds);
  }
}
