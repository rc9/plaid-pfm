import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { PlaidRepositoryPort } from "../ports/PlaidRepositoryPort";
import type { PlaidLink } from "../models/PlaidLink";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";
import type { Bill, UpsertBillInput } from "@/domains/bills/models/Bill";

export class PrismaPlaidAdapter implements PlaidRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async getPlaidLinks(userId: string): Promise<PlaidLink[]> {
    return this.db.getPlaidLinks(userId);
  }

  async getPlaidLink(id: string, userId: string): Promise<PlaidLink | null> {
    return this.db.getPlaidLink(id, userId);
  }

  async savePlaidLink(link: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink> {
    return this.db.savePlaidLink(link);
  }

  async updatePlaidLinkCursor(linkId: string, cursor: string): Promise<void> {
    return this.db.updatePlaidLinkCursor(linkId, cursor);
  }

  async updatePlaidLinkStatus(linkId: string, status: string): Promise<void> {
    return this.db.updatePlaidLinkStatus(linkId, status);
  }

  async deletePlaidLink(id: string, userId: string): Promise<void> {
    return this.db.deletePlaidLink(id, userId);
  }

  async getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]> {
    return this.db.getAccounts(filter);
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    return this.db.saveAccounts(accounts);
  }

  async upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void> {
    return this.db.upsertTransactions(transactions);
  }

  async deleteTransactions(transactionIds: string[]): Promise<void> {
    return this.db.deleteTransactions(transactionIds);
  }

  async getBills(userId: string, month?: string): Promise<Bill[]> {
    return this.db.getBills(userId, month);
  }

  async upsertBill(bill: UpsertBillInput): Promise<Bill> {
    return this.db.upsertBill(bill);
  }
}
