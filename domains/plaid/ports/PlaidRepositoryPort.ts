import type { PlaidLink } from "../models/PlaidLink";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";
import type { Bill, UpsertBillInput } from "@/domains/bills/models/Bill";

export interface PlaidRepositoryPort {
  getPlaidLinks(userId: string): Promise<PlaidLink[]>;
  getPlaidLink(id: string, userId: string): Promise<PlaidLink | null>;
  savePlaidLink(link: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink>;
  updatePlaidLinkCursor(linkId: string, cursor: string): Promise<void>;
  updatePlaidLinkStatus(linkId: string, status: string): Promise<void>;
  deletePlaidLink(id: string, userId: string): Promise<void>;
  getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]>;
  saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void>;
  upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void>;
  deleteTransactions(transactionIds: string[]): Promise<void>;
  getBills(userId: string, month?: string): Promise<Bill[]>;
  upsertBill(bill: UpsertBillInput): Promise<Bill>;
}
