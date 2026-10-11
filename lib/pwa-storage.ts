import { Account, Transaction, FinancialStats, TransactionFilters, CashflowBreakdownData } from "@/lib/db/types";
import { isDownloadedOnPhone } from "@/lib/pwa";
import {
  STORES,
  getItem,
  getAllItems,
  putItem,
  putManyItems,
  clearStore,
} from "@/lib/indexed-db";

export interface PlaidStoredConfig {
  clientId: string;
  secret: string;
  environment: string;
  updatedAt?: string;
}

/**
 * PWA local storage manager that uses IndexedDB to store financial data
 * ONLY when the application is downloaded / installed on a mobile phone.
 */
export const pwaStorage = {
  /**
   * Save accounts locally in IndexedDB.
   */
  async saveAccounts(accounts: Account[]): Promise<void> {
    if (!isDownloadedOnPhone() || accounts.length === 0) return;
    try {
      await putManyItems(STORES.ACCOUNTS, accounts);
    } catch (err) {
      console.warn("Failed to save accounts to IndexedDB:", err);
    }
  },

  /**
   * Retrieve cached accounts from IndexedDB.
   */
  async getAccounts(): Promise<Account[]> {
    if (!isDownloadedOnPhone()) return [];
    try {
      return await getAllItems<Account>(STORES.ACCOUNTS);
    } catch (err) {
      console.warn("Failed to get accounts from IndexedDB:", err);
      return [];
    }
  },

  /**
   * Save financial stats snapshot by cache key.
   */
  async saveStats(cacheKey: string, stats: FinancialStats): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await putItem(STORES.STATS, { key: cacheKey, stats, updated_at: new Date().toISOString() });
    } catch (err) {
      console.warn("Failed to save stats to IndexedDB:", err);
    }
  },

  /**
   * Retrieve cached financial stats by cache key.
   */
  async getStats(cacheKey: string): Promise<FinancialStats | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      const record = await getItem<{ key: string; stats: FinancialStats }>(STORES.STATS, cacheKey);
      return record ? record.stats : null;
    } catch (err) {
      console.warn("Failed to get stats from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Save cashflow breakdown snapshot by cache key.
   */
  async saveBreakdown(cacheKey: string, breakdown: CashflowBreakdownData): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await putItem(STORES.STATS, { key: `breakdown_${cacheKey}`, breakdown, updated_at: new Date().toISOString() });
    } catch (err) {
      console.warn("Failed to save breakdown to IndexedDB:", err);
    }
  },

  /**
   * Retrieve cached cashflow breakdown by cache key.
   */
  async getBreakdown(cacheKey: string): Promise<CashflowBreakdownData | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      const record = await getItem<{ key: string; breakdown: CashflowBreakdownData }>(STORES.STATS, `breakdown_${cacheKey}`);
      return record ? record.breakdown : null;
    } catch (err) {
      console.warn("Failed to get breakdown from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Save transactions locally in IndexedDB.
   */
  async saveTransactions(transactions: Transaction[]): Promise<void> {
    if (!isDownloadedOnPhone() || transactions.length === 0) return;
    try {
      await putManyItems(STORES.TRANSACTIONS, transactions);
    } catch (err) {
      console.warn("Failed to save transactions to IndexedDB:", err);
    }
  },

  /**
   * Retrieve and filter transactions from IndexedDB.
   */
  async getTransactions(
    filters: Partial<TransactionFilters> = {},
  ): Promise<{ transactions: Transaction[]; total: number }> {
    if (!isDownloadedOnPhone()) {
      return { transactions: [], total: 0 };
    }

    try {
      let txs = await getAllItems<Transaction>(STORES.TRANSACTIONS);

      // Filter by account ID
      if (filters.accountId && filters.accountId !== "all") {
        txs = txs.filter((t) => t.account_id === filters.accountId);
      }

      // Filter by search query
      if (filters.search && filters.search.trim()) {
        const query = filters.search.toLowerCase().trim();
        txs = txs.filter((t) =>
          t.name.toLowerCase().includes(query) ||
          (t.merchant_name && t.merchant_name.toLowerCase().includes(query)) ||
          (t.category && t.category.toLowerCase().includes(query))
        );
      }

      // Filter by category
      if (filters.category && filters.category !== "all") {
        txs = txs.filter((t) => t.category === filters.category);
      }

      // Filter by expense vs income
      if (filters.type && filters.type !== "all") {
        if (filters.type === "expense") {
          txs = txs.filter((t) => t.amount > 0);
        } else if (filters.type === "income") {
          txs = txs.filter((t) => t.amount < 0);
        }
      }

      // Filter by specific transaction IDs
      if (filters.transactionIds && filters.transactionIds.length > 0) {
        const idSet = new Set(filters.transactionIds);
        txs = txs.filter((t) => idSet.has(t.id));
      }

      // Filter by date range
      if (filters.startDate) {
        txs = txs.filter((t) => t.date >= filters.startDate!);
      }
      if (filters.endDate) {
        txs = txs.filter((t) => t.date <= filters.endDate!);
      }

      // Sorting
      const sortBy = filters.sortBy || "date";
      const sortOrder = filters.sortOrder || "desc";

      txs.sort((a, b) => {
        let diff = 0;
        if (sortBy === "date") {
          diff = new Date(a.date).getTime() - new Date(b.date).getTime();
        } else if (sortBy === "amount") {
          diff = Math.abs(a.amount) - Math.abs(b.amount);
        } else if (sortBy === "name") {
          diff = a.name.localeCompare(b.name);
        }
        return sortOrder === "asc" ? diff : -diff;
      });

      const total = txs.length;

      // Limit & Offset
      const offset = filters.offset || 0;
      const limit = filters.limit !== undefined ? filters.limit : 100;
      const paged = txs.slice(offset, offset + limit);

      return { transactions: paged, total };
    } catch (err) {
      console.warn("Failed to get transactions from IndexedDB:", err);
      return { transactions: [], total: 0 };
    }
  },

  /**
   * Save Plaid credentials locally in IndexedDB when downloaded on the phone.
   */
  async savePlaidConfig(config: PlaidStoredConfig): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await putItem(STORES.KEY_VALUE, {
        key: "plaid_config",
        value: {
          ...config,
          updatedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.warn("Failed to save Plaid config to IndexedDB:", err);
    }
  },

  /**
   * Retrieve Plaid credentials from IndexedDB when downloaded on the phone.
   */
  async getPlaidConfig(): Promise<PlaidStoredConfig | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      const record = await getItem<{ key: string; value: PlaidStoredConfig }>(
        STORES.KEY_VALUE,
        "plaid_config"
      );
      return record ? record.value : null;
    } catch (err) {
      console.warn("Failed to get Plaid config from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Save whether server environment variables configure Plaid in IndexedDB.
   */
  async saveServerPlaidStatus(isConfigured: boolean): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await putItem(STORES.KEY_VALUE, {
        key: "server_plaid_configured",
        value: isConfigured,
      });
    } catch (err) {
      console.warn("Failed to save server Plaid status to IndexedDB:", err);
    }
  },

  /**
   * Retrieve remembered server Plaid configuration status from IndexedDB.
   */
  async getServerPlaidStatus(): Promise<boolean | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      const record = await getItem<{ key: string; value: boolean }>(
        STORES.KEY_VALUE,
        "server_plaid_configured"
      );
      return record !== null && record !== undefined ? record.value : null;
    } catch (err) {
      console.warn("Failed to get server Plaid status from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Save authenticated user profile in IndexedDB when downloaded on the phone.
   */
  async saveAuthUser(user: { id: string; email: string; name: string | null; image: string | null } | null): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      if (user) {
        await putItem(STORES.KEY_VALUE, {
          key: "auth_user",
          value: user,
        });
      } else {
        await putItem(STORES.KEY_VALUE, {
          key: "auth_user",
          value: null,
        });
      }
    } catch (err) {
      console.warn("Failed to save auth user to IndexedDB:", err);
    }
  },

  /**
   * Retrieve cached authenticated user profile from IndexedDB.
   */
  async getAuthUser(): Promise<{ id: string; email: string; name: string | null; image: string | null } | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      const record = await getItem<{ key: string; value: { id: string; email: string; name: string | null; image: string | null } | null }>(
        STORES.KEY_VALUE,
        "auth_user"
      );
      return record?.value ?? null;
    } catch (err) {
      console.warn("Failed to get auth user from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Clears all local IndexedDB data for Ego PFM.
   */
  async clearAllLocalData(): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await clearStore(STORES.ACCOUNTS);
      await clearStore(STORES.TRANSACTIONS);
      await clearStore(STORES.STATS);
      await clearStore(STORES.KEY_VALUE);
    } catch (err) {
      console.warn("Failed to clear local data from IndexedDB:", err);
    }
  },
};
