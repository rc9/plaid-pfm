import { db as defaultDb } from "@/lib/db";
import type { DatabaseAdapter } from "@/lib/db/types";
import type { BenefitRepositoryPort } from "../ports/BenefitRepositoryPort";
import type {
  AccountBenefitStateRecord,
  UpsertAccountBenefitStateInput,
  AccountBenefitPeriodSnapshotRecord,
  UpsertAccountBenefitPeriodSnapshotInput,
} from "../models/Benefit";
import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";

export class PrismaBenefitAdapter implements BenefitRepositoryPort {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  async getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]> {
    return this.db.getAccounts(filter);
  }

  async getAccount(id: string, userId: string): Promise<Account | null> {
    return this.db.getAccount(id, userId);
  }

  async getTransactionsForAccount(accountId: string, options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }): Promise<Transaction[]> {
    return this.db.getTransactionsForAccount(accountId, options);
  }

  async getEarliestTransactionForAccount(accountId: string): Promise<Transaction | null> {
    return this.db.getEarliestTransactionForAccount(accountId);
  }

  async getLatestTransactionForAccount(accountId: string): Promise<Transaction | null> {
    return this.db.getLatestTransactionForAccount(accountId);
  }

  async getAccountBenefitStates(accountId: string): Promise<AccountBenefitStateRecord[]> {
    return this.db.getAccountBenefitStates(accountId);
  }

  async getAccountBenefitStatesByUser(userId: string): Promise<AccountBenefitStateRecord[]> {
    return this.db.getAccountBenefitStatesByUser(userId);
  }

  async getAccountBenefitState(accountId: string, benefitId: string): Promise<AccountBenefitStateRecord | null> {
    return this.db.getAccountBenefitState(accountId, benefitId);
  }

  async upsertAccountBenefitState(state: UpsertAccountBenefitStateInput): Promise<AccountBenefitStateRecord> {
    return this.db.upsertAccountBenefitState(state);
  }

  async deleteAccountBenefitStates(accountId: string): Promise<void> {
    return this.db.deleteAccountBenefitStates(accountId);
  }

  async getBenefitPeriodSnapshots(accountId: string): Promise<AccountBenefitPeriodSnapshotRecord[]> {
    return this.db.getBenefitPeriodSnapshots(accountId);
  }

  async getBenefitPeriodSnapshotsByUser(userId: string): Promise<AccountBenefitPeriodSnapshotRecord[]> {
    return this.db.getBenefitPeriodSnapshotsByUser(userId);
  }

  async saveBenefitPeriodSnapshots(snapshots: UpsertAccountBenefitPeriodSnapshotInput[]): Promise<void> {
    return this.db.saveBenefitPeriodSnapshots(snapshots);
  }

  async deleteBenefitPeriodSnapshots(accountId: string): Promise<void> {
    return this.db.deleteBenefitPeriodSnapshots(accountId);
  }
}
