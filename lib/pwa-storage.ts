import { Account, Transaction, FinancialStats, TransactionFilters, CashflowBreakdownData } from "@/lib/db/types";
import { isDownloadedOnPhone } from "@/lib/pwa";
import {
  STORES,
  getItem,
  getAllItems,
  putItem,
  putManyItems,
  deleteItem,
  deleteByPrefix,
  clearStore,
} from "@/lib/indexed-db";
import type { BillsCalendarData } from "@/services/bills.service";
import type { BenefitsDashboardData } from "@/lib/benefits/types";
import type { AccountsResponse } from "@/app-services/accounts/AccountsService";

/**
 * PWA local storage manager that uses IndexedDB to store financial data and API responses
 * ONLY when the application is downloaded / installed on a mobile phone.
 */
export const pwaStorage = {
  /**
   * Save a generic API web response in IndexedDB under STORES.KEY_VALUE.
   */
  async saveApiResponse<T>(endpointKey: string, data: T): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await putItem(STORES.KEY_VALUE, {
        key: `api:${endpointKey}`,
        value: data,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      console.warn(`Failed to save API response for ${endpointKey}:`, err);
    }
  },

  /**
   * Retrieve a generic API web response from IndexedDB.
   */
  async getApiResponse<T>(endpointKey: string): Promise<T | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      const record = await getItem<{ key: string; value: T; updated_at?: string }>(
        STORES.KEY_VALUE,
        `api:${endpointKey}`
      );
      return record ? record.value : null;
    } catch (err) {
      console.warn(`Failed to get API response for ${endpointKey}:`, err);
      return null;
    }
  },

  /**
   * Invalidate a single API web response by key.
   */
  async invalidateApiResponse(endpointKey: string): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await deleteItem(STORES.KEY_VALUE, `api:${endpointKey}`);
    } catch (err) {
      console.warn(`Failed to invalidate API response for ${endpointKey}:`, err);
    }
  },

  /**
   * Invalidate all API web responses matching a key prefix.
   */
  async invalidateApiResponsesByPrefix(prefix: string): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await deleteByPrefix(STORES.KEY_VALUE, `api:${prefix}`);
    } catch (err) {
      console.warn(`Failed to invalidate API responses by prefix ${prefix}:`, err);
    }
  },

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
   * Save accounts API response (accounts + links) in IndexedDB.
   */
  async saveAccountsResponse(data: AccountsResponse): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await this.saveApiResponse("accounts", data);
      if (data.accounts && data.accounts.length > 0) {
        await this.saveAccounts(data.accounts);
      }
    } catch (err) {
      console.warn("Failed to save accounts response to IndexedDB:", err);
    }
  },

  /**
   * Retrieve cached accounts API response.
   */
  async getAccountsResponse(): Promise<AccountsResponse | null> {
    return await this.getApiResponse<AccountsResponse>("accounts");
  },

  /**
   * Invalidate a specific account on write (e.g. rename).
   * Breaks the cache for this specific item and any downstream cached views.
   */
  async invalidateAccount(accountId: string): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await deleteItem(STORES.ACCOUNTS, accountId);
      await this.invalidateApiResponse("accounts");
      await this.invalidateBenefits();
      await this.invalidateBreakdown();
      await this.invalidateBills();
      await this.invalidateStats();
    } catch (err) {
      console.warn(`Failed to invalidate account ${accountId} from IndexedDB:`, err);
    }
  },

  /**
   * Invalidate all cached accounts.
   */
  async invalidateAccounts(): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await clearStore(STORES.ACCOUNTS);
      await this.invalidateApiResponse("accounts");
    } catch (err) {
      console.warn("Failed to invalidate accounts cache:", err);
    }
  },

  /**
   * Save bills calendar data for a specific month (e.g. "2026-10").
   */
  async saveBills(month: string, data: BillsCalendarData): Promise<void> {
    await this.saveApiResponse(`bills_${month}`, data);
  },

  /**
   * Retrieve cached bills calendar data for a specific month.
   */
  async getBills(month: string): Promise<BillsCalendarData | null> {
    return await this.getApiResponse<BillsCalendarData>(`bills_${month}`);
  },

  /**
   * Invalidate cached bills calendar data.
   */
  async invalidateBills(month?: string): Promise<void> {
    if (month) {
      await this.invalidateApiResponse(`bills_${month}`);
    } else {
      await this.invalidateApiResponsesByPrefix("bills_");
    }
  },

  /**
   * Invalidate cache when a bill is written or modified (paid, unpaid, updated).
   * Breaks the cache for this specific item / month.
   */
  async invalidateBill(billId: string, month?: string): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      if (month) {
        await this.invalidateBills(month);
      } else {
        await this.invalidateBills();
      }
    } catch (err) {
      console.warn(`Failed to invalidate bill cache for ${billId}:`, err);
    }
  },

  /**
   * Save credit card benefits dashboard data.
   */
  async saveBenefits(data: BenefitsDashboardData): Promise<void> {
    await this.saveApiResponse("benefits", data);
  },

  /**
   * Retrieve cached credit card benefits dashboard data.
   */
  async getBenefits(): Promise<BenefitsDashboardData | null> {
    return await this.getApiResponse<BenefitsDashboardData>("benefits");
  },

  /**
   * Invalidate cached benefits dashboard data.
   */
  async invalidateBenefits(): Promise<void> {
    await this.invalidateApiResponse("benefits");
  },

  /**
   * Save financial stats snapshot by cache key.
   */
  async saveStats(cacheKey: string, stats: FinancialStats): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await putItem(STORES.STATS, { key: cacheKey, stats, updated_at: new Date().toISOString() });
      await this.saveApiResponse(`stats_${cacheKey}`, stats);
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
      if (record) return record.stats;
      return await this.getApiResponse<FinancialStats>(`stats_${cacheKey}`);
    } catch (err) {
      console.warn("Failed to get stats from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Invalidate financial stats cache.
   */
  async invalidateStats(cacheKey?: string): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      if (cacheKey) {
        await deleteItem(STORES.STATS, cacheKey);
        await this.invalidateApiResponse(`stats_${cacheKey}`);
      } else {
        await clearStore(STORES.STATS);
        await this.invalidateApiResponsesByPrefix("stats_");
      }
    } catch (err) {
      console.warn("Failed to invalidate stats from IndexedDB:", err);
    }
  },

  /**
   * Save cashflow breakdown snapshot.
   * Avoids caching combinatorial filter permutations, caching the full response per timeframe & period.
   */
  async saveBreakdown(
    timeframeOrKey: string,
    periodOrData: string | CashflowBreakdownData,
    maybeData?: CashflowBreakdownData
  ): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      if (typeof periodOrData === "string" && maybeData) {
        const timeframe = timeframeOrKey;
        const period = periodOrData;
        await this.saveApiResponse(`breakdown_${timeframe}_${period}`, maybeData);
        await putItem(STORES.STATS, {
          key: `breakdown_${timeframe}_${period}`,
          breakdown: maybeData,
          updated_at: new Date().toISOString(),
        });
      } else {
        const cacheKey = timeframeOrKey;
        const data = periodOrData as CashflowBreakdownData;
        await this.saveApiResponse(`breakdown_${cacheKey}`, data);
        await putItem(STORES.STATS, {
          key: `breakdown_${cacheKey}`,
          breakdown: data,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (err) {
      console.warn("Failed to save breakdown to IndexedDB:", err);
    }
  },

  /**
   * Retrieve cached cashflow breakdown by timeframe and period (or legacy cache key).
   */
  async getBreakdown(
    timeframeOrKey: string,
    maybePeriod?: string
  ): Promise<CashflowBreakdownData | null> {
    if (!isDownloadedOnPhone()) return null;
    try {
      if (maybePeriod) {
        const cached = await this.getApiResponse<CashflowBreakdownData>(
          `breakdown_${timeframeOrKey}_${maybePeriod}`
        );
        if (cached) return cached;
        const record = await getItem<{ key: string; breakdown: CashflowBreakdownData }>(
          STORES.STATS,
          `breakdown_${timeframeOrKey}_${maybePeriod}`
        );
        return record ? record.breakdown : null;
      } else {
        const cached = await this.getApiResponse<CashflowBreakdownData>(
          `breakdown_${timeframeOrKey}`
        );
        if (cached) return cached;
        const record = await getItem<{ key: string; breakdown: CashflowBreakdownData }>(
          STORES.STATS,
          `breakdown_${timeframeOrKey}`
        );
        return record ? record.breakdown : null;
      }
    } catch (err) {
      console.warn("Failed to get breakdown from IndexedDB:", err);
      return null;
    }
  },

  /**
   * Batch save multiple cashflow breakdown snapshots (e.g. last 12 months) in IndexedDB.
   * Uses single readwrite transactions per store instead of one transaction per month.
   */
  async saveBreakdowns(
    timeframe: "monthly" | "yearly",
    breakdowns: Record<string, CashflowBreakdownData>
  ): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    const entries = Object.entries(breakdowns);
    if (entries.length === 0) return;
    try {
      const updatedAt = new Date().toISOString();
      const kvItems = entries.map(([period, data]) => ({
        key: `api:breakdown_${timeframe}_${period}`,
        value: data,
        updated_at: updatedAt,
      }));
      const statsItems = entries.map(([period, data]) => ({
        key: `breakdown_${timeframe}_${period}`,
        breakdown: data,
        updated_at: updatedAt,
      }));
      await Promise.all([
        putManyItems(STORES.KEY_VALUE, kvItems),
        putManyItems(STORES.STATS, statsItems),
      ]);
    } catch (err) {
      console.warn("Failed to batch save breakdowns to IndexedDB:", err);
    }
  },

  /**
   * Retrieve all cached cashflow breakdowns for a timeframe (e.g. "monthly" or "yearly").
   */
  async getBreakdowns(
    timeframe: "monthly" | "yearly"
  ): Promise<Record<string, CashflowBreakdownData>> {
    if (!isDownloadedOnPhone()) return {};
    try {
      const prefix = `api:breakdown_${timeframe}_`;
      const allKv = await getAllItems<{ key: string; value: CashflowBreakdownData }>(
        STORES.KEY_VALUE
      );
      const result: Record<string, CashflowBreakdownData> = {};
      for (const record of allKv) {
        if (record && typeof record.key === "string" && record.key.startsWith(prefix) && record.value) {
          const period = record.key.slice(prefix.length);
          if (period) {
            result[period] = record.value;
          }
        }
      }
      return result;
    } catch (err) {
      console.warn(`Failed to get ${timeframe} breakdowns from IndexedDB:`, err);
      return {};
    }
  },

  /**
   * Invalidate cashflow breakdown cache.
   */
  async invalidateBreakdown(timeframe?: string, period?: string): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      if (timeframe && period) {
        await this.invalidateApiResponse(`breakdown_${timeframe}_${period}`);
        await deleteItem(STORES.STATS, `breakdown_${timeframe}_${period}`);
      } else {
        await this.invalidateApiResponsesByPrefix("breakdown_");
        await deleteByPrefix(STORES.STATS, "breakdown_");
      }
    } catch (err) {
      console.warn("Failed to invalidate breakdown cache:", err);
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

      // Filter by account ID(s)
      const activeAccountIds = (filters.accountIds || []).filter((id) => id && id !== "all");
      if (activeAccountIds.length > 0) {
        const accountIdSet = new Set(activeAccountIds);
        txs = txs.filter((t) => accountIdSet.has(t.account_id));
      } else if (filters.accountId && filters.accountId !== "all") {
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
   * Invalidate all cached web API responses on client upon Plaid sync or demo seed.
   * Clears accounts, transactions, stats, and all API responses, while preserving
   * user auth session (auth_user).
   */
  async invalidateAllApiCache(): Promise<void> {
    if (!isDownloadedOnPhone()) return;
    try {
      await clearStore(STORES.ACCOUNTS);
      await clearStore(STORES.TRANSACTIONS);
      await clearStore(STORES.STATS);
      await this.invalidateApiResponsesByPrefix("");
    } catch (err) {
      console.warn("Failed to invalidate all API cache from IndexedDB:", err);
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

// Global listener to ensure any sync event invalidates client-side cached API responses
if (typeof window !== "undefined") {
  window.addEventListener("app:sync-complete", () => {
    pwaStorage.invalidateAllApiCache().catch((err) => {
      console.warn("Failed to auto-invalidate API cache on sync-complete:", err);
    });
  });
}

