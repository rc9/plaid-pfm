import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { SeedRepositoryPort } from "../ports/SeedRepositoryPort";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";

export class PrismaSeedAdapter implements SeedRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    return this.db.saveAccounts(accounts);
  }

  async upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void> {
    return this.db.upsertTransactions(transactions);
  }

  async deleteAccountBenefitStates(accountId: string): Promise<void> {
    return this.db.deleteAccountBenefitStates(accountId);
  }

  async getAccounts(filter: { userId: string }): Promise<Account[]> {
    return this.db.getAccounts(filter);
  }
}
