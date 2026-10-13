import { BillsCalendarData, EnrichedBillItem } from "@/domains/bills/services/BillsService";

export interface ScreenCacheEntry<T = unknown> {
  data: T;
  expiresAt: number;
}

export class ScreenCache {
  private cache: Map<string, Map<string, ScreenCacheEntry>>;
  private defaultTtlMs: number;

  constructor(defaultTtlMs: number = 10 * 60 * 1000) {
    this.cache = new Map();
    this.defaultTtlMs = defaultTtlMs;
  }

  /**
   * Retrieves a cached screen response for a given user.
   */
  get<T>(userId: string, screenKey: string): T | null {
    if (!userId || !screenKey) return null;
    const userMap = this.cache.get(userId);
    if (!userMap) return null;

    const entry = userMap.get(screenKey);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      userMap.delete(screenKey);
      return null;
    }

    try {
      return structuredClone(entry.data) as T;
    } catch {
      return entry.data as T;
    }
  }

  /**
   * Sets a screen cache entry for a given user.
   */
  set<T>(userId: string, screenKey: string, data: T, ttlMs?: number): void {
    if (!userId || !screenKey) return;
    let userMap = this.cache.get(userId);
    if (!userMap) {
      userMap = new Map();
      this.cache.set(userId, userMap);
    }

    const expiresAt = Date.now() + (ttlMs ?? this.defaultTtlMs);
    try {
      userMap.set(screenKey, { data: structuredClone(data), expiresAt });
    } catch {
      userMap.set(screenKey, { data, expiresAt });
    }
  }

  /**
   * Checks whether a valid cache entry exists.
   */
  has(userId: string, screenKey: string): boolean {
    return this.get(userId, screenKey) !== null;
  }

  /**
   * Invalidates all cached screens for a user.
   */
  invalidateUser(userId: string): void {
    if (!userId) return;
    this.cache.delete(userId);
  }

  /**
   * Invalidates a specific screen for a user.
   */
  invalidateScreen(userId: string, screenKey: string): void {
    if (!userId || !screenKey) return;
    const userMap = this.cache.get(userId);
    if (userMap) {
      userMap.delete(screenKey);
    }
  }

  /**
   * Invalidates screens starting with a prefix for a user.
   */
  invalidateScreenPrefix(userId: string, prefix: string): void {
    if (!userId || !prefix) return;
    const userMap = this.cache.get(userId);
    if (userMap) {
      for (const key of userMap.keys()) {
        if (key.startsWith(prefix)) {
          userMap.delete(key);
        }
      }
    }
  }

  /**
   * Clears all cache entries across all users.
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Writes through updated bill payment status across cached bills calendar screens for the user.
   */
  writeThroughBillStatus(
    userId: string,
    billId: string,
    isPaid: boolean,
    paidDate?: string | null,
    isPaidOverridden?: boolean,
    paidTransactionIds?: string[],
    updatedBill?: any,
    loadedTransactions?: any[]
  ): boolean {
    const userMap = this.cache.get(userId);
    if (!userMap) return false;

    let modifiedAny = false;
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowTime = new Date(`${todayStr}T00:00:00Z`).getTime();

    for (const [key, entry] of userMap.entries()) {
      if (!key.startsWith("bills:")) continue;

      const calendar = entry.data as BillsCalendarData;
      if (!calendar || !Array.isArray(calendar.bills)) continue;

      let billUpdated = false;
      for (const bill of calendar.bills) {
        const matches =
          bill.id === billId ||
          (updatedBill && bill.id === updatedBill.id) ||
          (updatedBill &&
            bill.accountId &&
            bill.accountId === updatedBill.accountId &&
            bill.dueDate === updatedBill.dueDate) ||
          (billId.startsWith("derived_") && bill.id === billId);

        if (matches) {
          billUpdated = true;
          modifiedAny = true;

          if (updatedBill?.id) {
            bill.id = updatedBill.id;
          }
          bill.isPaid = isPaid;
          bill.paidDate = isPaid ? (paidDate || todayStr) : null;
          if (isPaidOverridden !== undefined) {
            bill.isPaidOverridden = isPaidOverridden;
          }
          if (isPaidOverridden) {
            bill.isGuessedPaid = false;
          }
          bill.paidTransactionIds = isPaid ? (paidTransactionIds || []) : [];
          if (!isPaid || !paidTransactionIds || paidTransactionIds.length === 0) {
            bill.paidTransactions = [];
          } else if (loadedTransactions && loadedTransactions.length > 0) {
            bill.paidTransactions = loadedTransactions;
          } else if (bill.paidTransactions && Array.isArray(bill.paidTransactions)) {
            bill.paidTransactions = bill.paidTransactions.filter((tx: any) =>
              paidTransactionIds.includes(tx.id)
            );
          }

          if (isPaid) {
            bill.status = "paid";
          } else {
            const dueTime = new Date(`${bill.dueDate}T23:59:59Z`).getTime();
            const diffMs = dueTime - nowTime;
            const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24)) - 1;
            bill.daysRemaining = daysRemaining;

            if (bill.dueDate < todayStr) {
              bill.status = "overdue";
            } else if (bill.dueDate === todayStr) {
              bill.status = "due_today";
            } else if (daysRemaining <= 3 && daysRemaining >= 0) {
              bill.status = "due_soon";
            } else {
              bill.status = "upcoming";
            }
          }
        }
      }

      if (billUpdated) {
        // Recompute summary
        let totalStatementDue = 0;
        let totalMinimumDue = 0;
        let totalPaidThisMonth = 0;
        let upcomingCount = 0;
        let dueSoonCount = 0;
        let overdueCount = 0;
        let paidCount = 0;
        let nextBillDue: EnrichedBillItem | null = null;

        for (const b of calendar.bills) {
          totalStatementDue += b.statementAmount || 0;
          if (b.minimumAmountDue) totalMinimumDue += b.minimumAmountDue;

          if (b.isPaid) {
            totalPaidThisMonth += b.statementAmount || 0;
            paidCount++;
          } else {
            if (b.status === "overdue") overdueCount++;
            else if (b.status === "due_soon" || b.status === "due_today") dueSoonCount++;
            else upcomingCount++;

            if (!nextBillDue) {
              nextBillDue = b;
            }
          }
        }

        calendar.summary = {
          totalStatementDue,
          totalMinimumDue,
          totalPaidThisMonth,
          upcomingCount,
          dueSoonCount,
          overdueCount,
          paidCount,
          nextBillDue,
        };
      }
    }

    return modifiedAny;
  }

  /**
   * Writes through updated account name across all cached screens for the user.
   */
  writeThroughAccountName(
    userId: string,
    accountId: string,
    newName: string
  ): boolean {
    const userMap = this.cache.get(userId);
    if (!userMap) return false;

    let modifiedAny = false;

    for (const [key, entry] of userMap.entries()) {
      const data = entry.data as any;
      if (!data) continue;

      // 1. Accounts screen ("accounts")
      if (key === "accounts" && Array.isArray(data.accounts)) {
        for (const acc of data.accounts) {
          if (acc.id === accountId) {
            acc.name = newName;
            modifiedAny = true;
          }
        }
      }

      // 2. Stats screen ("stats")
      if (key === "stats" && Array.isArray(data.accounts)) {
        for (const acc of data.accounts) {
          if (acc.id === accountId) {
            acc.name = newName;
            modifiedAny = true;
          }
        }
      }

      // 3. Breakdown screens ("breakdown*")
      if (key.startsWith("breakdown") && Array.isArray(data.accounts)) {
        for (const acc of data.accounts) {
          if (acc.id === accountId) {
            acc.name = newName;
            modifiedAny = true;
          }
        }
      }

      // 4. Benefits screen ("benefits")
      if (key === "benefits" && Array.isArray(data.cards)) {
        for (const card of data.cards) {
          if (card.account && card.account.id === accountId) {
            card.account.name = newName;
            modifiedAny = true;
          }
        }
      }

      // 5. Bills screens ("bills*")
      if (key.startsWith("bills") && Array.isArray(data.bills)) {
        for (const bill of data.bills) {
          if (bill.account && bill.account.id === accountId) {
            bill.account.name = newName;
            modifiedAny = true;
          }
        }
        if (data.summary?.nextBillDue?.account?.id === accountId) {
          data.summary.nextBillDue.account.name = newName;
          modifiedAny = true;
        }
      }
    }

    return modifiedAny;
  }
}

// Preserve singleton across hot reloading in development
const globalForCache = globalThis as unknown as {
  screenCacheInstance?: ScreenCache;
};

export const screenCache = globalForCache.screenCacheInstance || new ScreenCache();

if (process.env.NODE_ENV !== "production") {
  globalForCache.screenCacheInstance = screenCache;
}
