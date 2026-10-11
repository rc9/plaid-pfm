import type {
  Transaction,
  FinancialStats,
  CashflowBreakdownData,
} from "@/domains/transactions/models/Transaction";

export class TransactionsClientService {
  async getTransactions(params?: Record<string, string | number | undefined>): Promise<{
    transactions: Transaction[];
    total: number;
  }> {
    const query = new URLSearchParams();
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") {
          query.set(key, String(value));
        }
      }
    }
    const url = `/api/transactions${query.toString() ? `?${query.toString()}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch transactions: ${res.statusText}`);
    }
    return res.json();
  }

  async getStats(params?: Record<string, string | undefined>): Promise<FinancialStats> {
    const query = new URLSearchParams();
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") {
          query.set(key, String(value));
        }
      }
    }
    const url = `/api/stats${query.toString() ? `?${query.toString()}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch stats: ${res.statusText}`);
    }
    return res.json();
  }

  async getBreakdown(params?: Record<string, string | undefined>): Promise<CashflowBreakdownData> {
    const query = new URLSearchParams();
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") {
          query.set(key, String(value));
        }
      }
    }
    const url = `/api/breakdown${query.toString() ? `?${query.toString()}` : ""}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch breakdown: ${res.statusText}`);
    }
    return res.json();
  }
}

export const transactionsClientService = new TransactionsClientService();
