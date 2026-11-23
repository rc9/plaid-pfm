import type {
  AccountBenefitStateRecord,
  UpsertAccountBenefitStateInput,
  AccountBenefitPeriodSnapshotRecord,
  UpsertAccountBenefitPeriodSnapshotInput,
} from "../models/Benefit";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";

export interface BenefitRepositoryPort {
  getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]>;
  getAccount(id: string, userId: string): Promise<Account | null>;
  getTransactionsForAccount(accountId: string, options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }): Promise<Transaction[]>;
  getEarliestTransactionForAccount(accountId: string): Promise<Transaction | null>;
  getLatestTransactionForAccount(accountId: string): Promise<Transaction | null>;
  getAccountBenefitStates(accountId: string): Promise<AccountBenefitStateRecord[]>;
  getAccountBenefitStatesByUser(userId: string): Promise<AccountBenefitStateRecord[]>;
  getAccountBenefitState(accountId: string, benefitId: string): Promise<AccountBenefitStateRecord | null>;
  upsertAccountBenefitState(state: UpsertAccountBenefitStateInput): Promise<AccountBenefitStateRecord>;
  deleteAccountBenefitStates(accountId: string): Promise<void>;
  getBenefitPeriodSnapshots(accountId: string): Promise<AccountBenefitPeriodSnapshotRecord[]>;
  getBenefitPeriodSnapshotsByUser(userId: string): Promise<AccountBenefitPeriodSnapshotRecord[]>;
  saveBenefitPeriodSnapshots(snapshots: UpsertAccountBenefitPeriodSnapshotInput[]): Promise<void>;
  deleteBenefitPeriodSnapshots(accountId: string): Promise<void>;
}
