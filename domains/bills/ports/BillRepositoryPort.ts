import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
} from "../models/Bill";
import type { Statement, UpsertStatementInput } from "@/lib/db/types";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction, TransactionFilters } from "@/domains/transactions/models/Transaction";

export interface BillRepositoryPort {
  getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]>;
  getAccount(id: string, userId: string): Promise<Account | null>;
  getBills(userId: string, month?: string): Promise<Bill[]>;
  getBill(id: string, userId: string): Promise<Bill | null>;
  upsertBill(bill: UpsertBillInput): Promise<Bill>;
  markBillPaid(id: string, userId: string, isPaid: boolean, paidDate?: string, isPaidOverridden?: boolean, paidTransactionIds?: string[]): Promise<Bill>;
  updateBillDueDate(id: string, userId: string, dueDateOverride: string | null): Promise<Bill>;
  deleteBill(id: string, userId: string): Promise<void>;
  getBillNotificationSettings(userId: string): Promise<BillNotificationSettings | null>;
  upsertBillNotificationSettings(settings: UpsertBillNotificationSettingsInput): Promise<BillNotificationSettings>;
  getTransactionsForAccount(accountId: string, options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }): Promise<Transaction[]>;
  getTransactions(filters: TransactionFilters): Promise<{ transactions: Transaction[]; total: number }>;
  getStatements(userId: string, month?: string): Promise<Statement[]>;
  getStatement(accountId: string, dueDate: string): Promise<Statement | null>;
  upsertStatement(statement: UpsertStatementInput): Promise<Statement>;
}
