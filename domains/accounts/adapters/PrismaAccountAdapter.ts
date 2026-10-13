import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { AccountRepositoryPort } from "../ports/AccountRepositoryPort";
import type { Account } from "../models/Account";
import type { PlaidLink } from "@/domains/plaid/models/PlaidLink";

export class PrismaAccountAdapter implements AccountRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]> {
    return this.db.getAccounts(filter);
  }

  async getAccount(id: string, userId: string): Promise<Account | null> {
    return this.db.getAccount(id, userId);
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    return this.db.saveAccounts(accounts);
  }

  async updateAccountName(id: string, userId: string, name: string): Promise<Account> {
    return this.db.updateAccountName(id, userId, name);
  }

  async getPlaidLinks(userId: string): Promise<PlaidLink[]> {
    return this.db.getPlaidLinks(userId);
  }
}
