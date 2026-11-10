import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
} from "../models/Bill";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/lib/db/types";

export interface BillRepositoryPort {
  getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]>;
  getBills(userId: string, month?: string): Promise<Bill[]>;
  getBill(id: string, userId: string): Promise<Bill | null>;
  upsertBill(bill: UpsertBillInput): Promise<Bill>;
  markBillPaid(id: string, userId: string, isPaid: boolean, paidDate?: string, isPaidOverridden?: boolean): Promise<Bill>;
  updateBillDueDate(id: string, userId: string, dueDate: string, isDueDateOverridden?: boolean): Promise<Bill>;
  deleteBill(id: string, userId: string): Promise<void>;
  getBillNotificationSettings(userId: string): Promise<BillNotificationSettings | null>;
  upsertBillNotificationSettings(settings: UpsertBillNotificationSettingsInput): Promise<BillNotificationSettings>;
  getTransactionsForAccount?(accountId: string, options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }): Promise<Transaction[]>;
}
