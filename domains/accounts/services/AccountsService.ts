import { DatabaseAdapter, Account, PlaidLink } from "@/lib/db/types";
import { db as defaultDb } from "@/lib/db";

export class AccountsService {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  /**
   * Fetches all accounts and connected Plaid links for a given user.
   */
  async getUserAccountsAndLinks(userId: string): Promise<{
    accounts: Account[];
    links: PlaidLink[];
  }> {
    const accounts = await this.db.getAccounts({ userId });
    const links = await this.db.getPlaidLinks(userId);
    return { accounts, links };
  }
}

export const accountsService = new AccountsService();
