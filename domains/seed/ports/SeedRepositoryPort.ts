import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";

export interface SeedRepositoryPort {
  saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void>;
  upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void>;
  deleteAccountBenefitStates(accountId: string): Promise<void>;
  getAccounts(filter: { userId: string }): Promise<Account[]>;
}
