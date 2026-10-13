export interface ScreenCacheEntry<T = unknown> {
  data: T;
  expiresAt: number;
}

/**
 * Pure, domain-agnostic in-memory cache layer for full screen responses.
 * Contains no business or domain logic.
 */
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
   * Retrieves all cached screen entries for a user, optionally matching a key prefix.
   */
  getScreens<T = unknown>(userId: string, prefix?: string): Array<{ key: string; data: T }> {
    if (!userId) return [];
    const userMap = this.cache.get(userId);
    if (!userMap) return [];

    const now = Date.now();
    const result: Array<{ key: string; data: T }> = [];

    for (const [key, entry] of userMap.entries()) {
      if (now > entry.expiresAt) {
        userMap.delete(key);
        continue;
      }
      if (!prefix || key.startsWith(prefix)) {
        try {
          result.push({ key, data: structuredClone(entry.data) as T });
        } catch {
          result.push({ key, data: entry.data as T });
        }
      }
    }
    return result;
  }

  /**
   * Allows service layers to mutate or transform cached screens for a user.
   * The cache remains agnostic of domain models and business logic.
   */
  updateUserScreens<T = any>(
    userId: string,
    updater: (screenKey: string, currentData: T) => T | void
  ): boolean {
    if (!userId) return false;
    const userMap = this.cache.get(userId);
    if (!userMap) return false;

    const now = Date.now();
    let modifiedAny = false;

    for (const [key, entry] of userMap.entries()) {
      if (now > entry.expiresAt) {
        userMap.delete(key);
        continue;
      }

      const updated = updater(key, entry.data as T);
      if (updated !== undefined) {
        try {
          entry.data = structuredClone(updated);
        } catch {
          entry.data = updated;
        }
        modifiedAny = true;
      } else {
        // In-place mutation of entry.data
        modifiedAny = true;
      }
    }

    return modifiedAny;
  }

  /**
   * Clears all cache entries across all users.
   */
  clear(): void {
    this.cache.clear();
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
