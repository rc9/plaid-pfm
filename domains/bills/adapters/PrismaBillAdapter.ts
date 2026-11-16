import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { BillRepositoryPort } from "../ports/BillRepositoryPort";
import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
} from "../models/Bill";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction, TransactionFilters } from "@/domains/transactions/models/Transaction";

export class PrismaBillAdapter implements BillRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]> {
    return this.db.getAccounts(filter);
  }

  async getAccount(id: string, userId: string): Promise<Account | null> {
    return this.db.getAccount(id, userId);
  }

  async getBills(userId: string, month?: string): Promise<Bill[]> {
    return this.db.getBills(userId, month);
  }

  async getBill(id: string, userId: string): Promise<Bill | null> {
    return this.db.getBill(id, userId);
  }

  async upsertBill(bill: UpsertBillInput): Promise<Bill> {
    return this.db.upsertBill(bill);
  }

  async markBillPaid(id: string, userId: string, isPaid: boolean, paidDate?: string, isPaidOverridden?: boolean, paidTransactionIds?: string[]): Promise<Bill> {
    return this.db.markBillPaid(id, userId, isPaid, paidDate, isPaidOverridden, paidTransactionIds);
  }

  async updateBillDueDate(id: string, userId: string, dueDateOverride: string | null): Promise<Bill> {
    return this.db.updateBillDueDate(id, userId, dueDateOverride);
  }

  async deleteBill(id: string, userId: string): Promise<void> {
    return this.db.deleteBill(id, userId);
  }

  async getBillNotificationSettings(userId: string): Promise<BillNotificationSettings | null> {
    return this.db.getBillNotificationSettings(userId);
  }

  async upsertBillNotificationSettings(settings: UpsertBillNotificationSettingsInput): Promise<BillNotificationSettings> {
    return this.db.upsertBillNotificationSettings(settings);
  }

  async getTransactionsForAccount(accountId: string, options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }): Promise<Transaction[]> {
    return this.db.getTransactionsForAccount(accountId, options);
  }

  async getTransactions(filters: TransactionFilters): Promise<{ transactions: Transaction[]; total: number }> {
    return this.db.getTransactions(filters);
  }

  async getStatements(userId: string, month?: string) {
    return this.db.getStatements(userId, month);
  }

  async getStatement(accountId: string, dueDate: string) {
    return this.db.getStatement(accountId, dueDate);
  }

  async upsertStatement(statement: any) {
    return this.db.upsertStatement(statement);
  }
}
