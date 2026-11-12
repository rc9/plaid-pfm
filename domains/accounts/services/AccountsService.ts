import type { Account } from "../models/Account";
import type { PlaidLink } from "@/domains/plaid/models/PlaidLink";
import type { AccountRepositoryPort } from "../ports/AccountRepositoryPort";
import { PrismaAccountAdapter } from "../adapters/PrismaAccountAdapter";
import { screenCache } from "@/lib/cache/screen-cache";
import { ValidationError } from "@/lib/errors";

export class AccountsService {
  constructor(private readonly repository: AccountRepositoryPort = new PrismaAccountAdapter()) {}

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

    const accounts = await this.repository.getAccounts({ userId });
    const links = await this.repository.getPlaidLinks(userId);
    const result = { accounts, links };
    screenCache.set(userId, "accounts", result);
    return result;
  }

  /**
   * Updates an account's display name in the database and writes through the cache.
   */
  async updateAccountName(userId: string, accountId: string, name: string): Promise<Account> {
    if (!userId || typeof userId !== "string" || !userId.trim()) {
      throw new ValidationError("User ID is required");
    }
    if (!accountId || typeof accountId !== "string" || !accountId.trim()) {
      throw new ValidationError("Account ID is required");
    }
    if (!name || typeof name !== "string" || !name.trim()) {
      throw new ValidationError("Account name is required and cannot be empty");
    }
    const cleanName = name.trim();
    const updated = await this.repository.updateAccountName(accountId, userId, cleanName);
    this.writeThroughAccountName(userId, accountId, cleanName);
    return updated;
  }

  /**
   * Writes through updated account name across all cached screens for the user.
   */
  writeThroughAccountName(userId: string, accountId: string, newName: string): boolean {
    return screenCache.updateUserScreens(userId, (key, data: any) => {
      if (!data) return;

      // 1. Accounts screen ("accounts")
      if (key === "accounts" && Array.isArray(data.accounts)) {
        for (const acc of data.accounts) {
          if (acc.id === accountId) {
            acc.name = newName;
          }
        }
      }

      // 2. Stats screen ("stats")
      if (key === "stats" && Array.isArray(data.accounts)) {
        for (const acc of data.accounts) {
          if (acc.id === accountId || acc.accountId === accountId) {
            if ("name" in acc) acc.name = newName;
            if ("accountName" in acc) acc.accountName = newName;
          }
        }
      }

      // 3. Breakdown screens ("breakdown*")
      if (key.startsWith("breakdown") && Array.isArray(data.accounts)) {
        for (const acc of data.accounts) {
          if (acc.id === accountId) {
            acc.name = newName;
          }
        }
      }

      // 4. Benefits screen ("benefits")
      if (key === "benefits" && Array.isArray(data.cards)) {
        for (const card of data.cards) {
          if (card.account && card.account.id === accountId) {
            card.account.name = newName;
          }
        }
      }

      // 5. Bills screens ("bills*")
      if (key.startsWith("bills") && Array.isArray(data.bills)) {
        for (const bill of data.bills) {
          if (bill.account && bill.account.id === accountId) {
            bill.account.name = newName;
          }
        }
        if (data.summary?.nextBillDue?.account?.id === accountId) {
          data.summary.nextBillDue.account.name = newName;
        }
      }
    });
  }
}

export const accountsService = new AccountsService();
