import type { Account } from "../models/Account";
import type { PlaidLink } from "@/domains/plaid/models/PlaidLink";

export interface AccountRepositoryPort {
  getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]>;
  getAccount(id: string, userId: string): Promise<Account | null>;
  saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void>;
  updateAccountName?(id: string, userId: string, name: string): Promise<Account>;
  getPlaidLinks?(userId: string): Promise<PlaidLink[]>;
}
