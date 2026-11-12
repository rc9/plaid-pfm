import type {
  TransactionFilters,
  TransactionStatsFilters,
  CashflowBreakdownFilters,
  FinancialStats,
  CashflowBreakdownData,
  Transaction,
} from "../models/Transaction";
import type { TransactionRepositoryPort } from "../ports/TransactionRepositoryPort";
import { PrismaTransactionAdapter } from "../adapters/PrismaTransactionAdapter";
import { screenCache } from "@/lib/cache/screen-cache";

export class TransactionsService {
  constructor(private readonly repository: TransactionRepositoryPort = new PrismaTransactionAdapter()) {}

  /**
   * Retrieves a paginated and filtered list of transactions for a user.
   */
  async getTransactions(filters: TransactionFilters): Promise<{
    transactions: Transaction[];
    total: number;
  }> {
    return this.repository.getTransactions(filters);
  }

  /**
   * Calculates financial overview statistics (income, expenses, net, category breakdown).
   * Caches the overall (unfiltered) response per user.
   */
  async getStats(filters: TransactionStatsFilters): Promise<FinancialStats> {
    const isOverall =
      (!filters.accountId || filters.accountId === "all") &&
      (!filters.accountType || filters.accountType === "all") &&
      !filters.startDate &&
      !filters.endDate &&
      !filters.month &&
      !filters.allTime;

    if (isOverall) {
      const cached = screenCache.get<FinancialStats>(filters.userId, "stats");
      if (cached) {
        return cached;
      }
    }

    const stats = await this.repository.getTransactionStats(filters);

    if (isOverall) {
      screenCache.set(filters.userId, "stats", stats);
    }

    return stats;
  }

  /**
   * Calculates detailed monthly or yearly cashflow breakdown.
   * Caches the overall (unfiltered by account/category) response per timeframe/period.
   */
  async getCashflowBreakdown(filters: CashflowBreakdownFilters): Promise<CashflowBreakdownData> {
    const isOverall =
      (!filters.accountId || filters.accountId === "all") &&
      (!filters.accountIds || filters.accountIds.length === 0) &&
      (!filters.category || filters.category === "all") &&
      (!filters.categories || filters.categories.length === 0);

    const screenKey = `breakdown:${filters.timeframe || "monthly"}:${filters.month || filters.year || "current"}`;

    if (isOverall) {
      const cached = screenCache.get<CashflowBreakdownData>(filters.userId, screenKey);
      if (cached) {
        return cached;
      }
    }

    const breakdown = await this.repository.getCashflowBreakdown(filters);

    if (isOverall) {
      screenCache.set(filters.userId, screenKey, breakdown);
    }

    return breakdown;
  }
}

export const transactionsService = new TransactionsService();
