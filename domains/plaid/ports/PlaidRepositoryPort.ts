import type { PlaidLink } from "../models/PlaidLink";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";

export interface PlaidRepositoryPort {
  getPlaidLinks(userId: string): Promise<PlaidLink[]>;
  getPlaidLink(id: string, userId: string): Promise<PlaidLink | null>;
  savePlaidLink(link: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink>;
  updatePlaidLinkCursor(linkId: string, cursor: string): Promise<void>;
  deletePlaidLink(id: string, userId: string): Promise<void>;
  saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void>;
  upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void>;
  deleteTransactions(transactionIds: string[]): Promise<void>;
}
