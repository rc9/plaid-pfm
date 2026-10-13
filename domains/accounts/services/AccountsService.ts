import { DatabaseAdapter, Account, PlaidLink } from "@/lib/db/types";
import { db as defaultDb } from "@/lib/db";
import { screenCache } from "@/lib/cache/screen-cache";

export class AccountsService {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  /**
   * Fetches all accounts and connected Plaid links for a given user.
   */
  async getUserAccountsAndLinks(userId: string): Promise<{
    accounts: Account[];
    links: PlaidLink[];
  }> {
    const cached = screenCache.get<{ accounts: Account[]; links: PlaidLink[] }>(userId, "accounts");
    if (cached) {
      return cached;
    }

    const accounts = await this.db.getAccounts({ userId });
    const links = await this.db.getPlaidLinks(userId);
    const result = { accounts, links };
    screenCache.set(userId, "accounts", result);
    return result;
  }

  /**
   * Updates an account's display name in the database and writes through the cache.
   */
  async updateAccountName(userId: string, accountId: string, name: string): Promise<Account> {
    const updated = await this.db.updateAccountName(accountId, userId, name);
    screenCache.writeThroughAccountName(userId, accountId, name);
    return updated;
  }
}

export const accountsService = new AccountsService();
