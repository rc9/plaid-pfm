import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";
import type { PlaidLink } from "../models/PlaidLink";
import type { PlaidRepositoryPort } from "../ports/PlaidRepositoryPort";
import { PrismaPlaidAdapter } from "../adapters/PrismaPlaidAdapter";
import {
  syncPlaidTransactions,
  fetchPlaidAccounts,
  fetchPlaidLiabilities,
  extractNormalizedLiabilities,
  NormalizedAccountLiability,
  exchangePlaidPublicToken,
  createPlaidLinkToken,
  CreatePlaidLinkTokenOptions,
  removePlaidItem,
  isPlaidItemGoneError,
  isPlaidItemAuthError,
} from "@/lib/plaid";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { benefitsService as defaultBenefitsService, BenefitsService } from "@/domains/benefits/services/BenefitsService";
import { deriveMinimumPayment } from "@/domains/bills/services/BillsService";
import type { Bill, UpsertBillInput } from "@/domains/bills/models/Bill";
import { screenCache } from "@/lib/cache/screen-cache";
import crypto from "crypto";

export function generateStableAccountId(): string {
  // cuid-compatible format (lowercase c followed by random hex)
  return "c" + crypto.randomBytes(12).toString("hex");
}

export interface SyncStatusResult {
  lastRefreshedAt: string | null;
  lastSyncStatus: "success" | "error";
}

export interface SyncUserDataResult {
  success: boolean;
  message?: string;
  lastRefreshedAt: string;
  synced: {
    added: number;
    modified: number;
    removed: number;
  };
  benefits: {
    checked: boolean;
    reloaded: boolean;
    reloadedAccountIds: string[];
  };
}

export interface ExchangeAndLinkParams {
  publicToken: string;
  institution?: {
    institution_id?: string;
    name?: string;
  } | null;
}

/**
 * Resolves transaction name preserving facilitator/marketplace context (e.g. DoorDash).
 * If Plaid or an ingestion step sanitized the primary name or merchant_name to a store like "Walgreens"
 * but counterparties or original_description indicate DoorDash facilitator context, preserve DoorDash.
 */
export function resolveIngestedTransactionName(tx: any): string {
  const primaryName = tx.name || "";
  const nameLower = primaryName.toLowerCase();
  if (nameLower.includes("doordash") || nameLower.includes("door dash")) {
    return primaryName;
  }

  // Check original_description from bank
  const origDesc = typeof tx.original_description === "string" ? tx.original_description : "";
  const origLower = origDesc.toLowerCase();
  const hasDoorDashInOrig = origLower.includes("doordash") || origLower.includes("door dash");

  // Check counterparties (e.g. marketplace or facilitator)
  const counterparties: any[] = Array.isArray(tx.counterparties) ? tx.counterparties : [];
  const hasDoorDashCounterparty = counterparties.some((c) => {
    const cName = (c?.name || "").toLowerCase();
    return cName.includes("doordash") || cName.includes("door dash");
  });

  if (hasDoorDashInOrig || hasDoorDashCounterparty) {
    if (origDesc && (origLower.includes("doordash") || origLower.includes("door dash"))) {
      return origDesc;
    }
    return primaryName ? `DoorDash*${primaryName}` : "DoorDash";
  }

  return primaryName;
}

export interface ExchangeAndLinkResult {
  success: boolean;
  linkId: string;
  itemId: string;
  accountsCount: number;
  syncedTransactions: number;
}

export interface PublicPlaidLinkSummary {
  id: string;
  item_id: string;
  institution_id: string | null;
  institution_name: string | null;
  status: string;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface UpdateLinkResult {
  success: boolean;
  linkId: string;
  itemId: string;
  accountsCount: number;
  synced: {
    added: number;
    modified: number;
    removed: number;
  };
}

export interface PlaidApiAdapter {
  fetchPlaidAccounts: (accessToken: string) => Promise<any>;
  fetchPlaidLiabilities?: (accessToken: string) => Promise<any>;
  syncPlaidTransactions: (accessToken: string, cursor: string | null) => Promise<any>;
  exchangePlaidPublicToken: (publicToken: string) => Promise<{ access_token: string; item_id: string }>;
  createPlaidLinkToken: (userId: string, options?: CreatePlaidLinkTokenOptions) => Promise<{ link_token: string; expiration: string }>;
  removePlaidItem: (accessToken: string) => Promise<{ request_id: string }>;
}

export class PlaidService {
  private readonly explicitBenefitsService?: BenefitsService;
  private readonly plaidApi: PlaidApiAdapter;

  constructor(
    private readonly repository: PlaidRepositoryPort = new PrismaPlaidAdapter(),
    benefitsService?: BenefitsService,
    plaidApi?: Partial<PlaidApiAdapter>
  ) {
    this.explicitBenefitsService = benefitsService;
    this.plaidApi = {
      fetchPlaidAccounts,
      fetchPlaidLiabilities,
      syncPlaidTransactions,
      exchangePlaidPublicToken,
      createPlaidLinkToken,
      removePlaidItem,
      ...plaidApi,
    };
  }

  private getBenefits(): BenefitsService {
    return this.explicitBenefitsService || defaultBenefitsService;
  }

  /**
   * Retrieves the current sync and health status across connected Plaid links for a user.
   */
  async getSyncStatus(userId: string): Promise<SyncStatusResult> {
    const links = await this.repository.getPlaidLinks(userId);
    const accounts = await this.repository.getAccounts({ userId });

    let latestTimestamp: string | null = null;
    let anyLinkError = false;

    for (const link of links) {
      if (link.status === "error" || link.status === "bad") {
        anyLinkError = true;
      }
      if (link.updated_at) {
        if (!latestTimestamp || new Date(link.updated_at).getTime() > new Date(latestTimestamp).getTime()) {
          latestTimestamp = link.updated_at;
        }
      }
    }

    for (const acc of accounts) {
      if (acc.updated_at) {
        if (!latestTimestamp || new Date(acc.updated_at).getTime() > new Date(latestTimestamp).getTime()) {
          latestTimestamp = acc.updated_at;
        }
      }
    }

    return {
      lastRefreshedAt: latestTimestamp,
      lastSyncStatus: anyLinkError ? "error" : "success",
    };
  }

  /**
   * Synchronizes balances and incremental transactions for all connected links of a user.
   */
  async syncUserData(userId: string): Promise<SyncUserDataResult> {
    const links = await this.repository.getPlaidLinks(userId);

    if (links.length === 0) {
      let benefitsCheck = { checked: true, reloaded: false, reloadedAccountIds: [] as string[] };
      try {
        benefitsCheck = await this.getBenefits().checkAndReloadUserBenefits(userId);
      } catch (err: any) {
        console.error("Error checking/reloading benefits when no links to sync:", err?.message);
      }

      return {
        success: true,
        message: "No connected accounts to sync.",
        lastRefreshedAt: new Date().toISOString(),
        synced: { added: 0, modified: 0, removed: 0 },
        benefits: benefitsCheck,
      };
    }

    let totalAdded = 0;
    let totalModified = 0;
    let totalRemoved = 0;

    for (const link of links) {
      if (link.access_token === "access-demo-token") {
        continue;
      }

      const linkResult = await this.syncSingleLink(userId, link);
      totalAdded += linkResult.added;
      totalModified += linkResult.modified;
      totalRemoved += linkResult.removed;
    }

    // 3. Trigger benefits verification
    let benefitsCheck = { checked: true, reloaded: false, reloadedAccountIds: [] as string[] };
    try {
      benefitsCheck = await this.getBenefits().checkAndReloadUserBenefits(userId);
    } catch (err: any) {
      console.error("Error checking/reloading benefits after Plaid sync:", err?.message);
    }

    screenCache.invalidateUser(userId);

    return {
      success: true,
      lastRefreshedAt: new Date().toISOString(),
      synced: {
        added: totalAdded,
        modified: totalModified,
        removed: totalRemoved,
      },
      benefits: benefitsCheck,
    };
  }

  private async syncSingleLink(
    userId: string,
    link: PlaidLink
  ): Promise<{ added: number; modified: number; removed: number; accountsCount: number }> {
    let addedCount = 0;
    let modifiedCount = 0;
    let removedCount = 0;
    let accountsCount = 0;
    let authFailure = false;
    let anySuccess = false;

    // 1. Update balances and liabilities
    let liabilitiesMap = new Map<string, NormalizedAccountLiability>();
    if (this.plaidApi.fetchPlaidLiabilities) {
      try {
        const liabilitiesData = await this.plaidApi.fetchPlaidLiabilities(link.access_token);
        liabilitiesMap = extractNormalizedLiabilities(liabilitiesData?.liabilities);
      } catch (err: any) {
        // Liabilities product may not be supported by the item or institution (e.g. depository-only banks)
        console.log(`Liabilities not available for link ${link.id}:`, err?.message);
      }
    }

    try {
      const accountsData = await this.plaidApi.fetchPlaidAccounts(link.access_token);
      const existingAccounts = await this.repository.getAccounts({ userId, itemId: link.id });
      const existingMap = new Map(
        existingAccounts.map((ea) => [ea.plaid_account_id, ea])
      );

      const updatedAccounts: Omit<Account, "created_at" | "updated_at">[] = accountsData.accounts.map((a: any) => {
        const existing = existingMap.get(a.account_id);
        const isCustomName = Boolean(existing && existing.name && existing.name !== a.name);
        const resolvedName = existing?.name || a.name;
        const resolvedOfficialName = isCustomName
          ? existing?.official_name || existing?.name || a.official_name || null
          : existing?.official_name || a.official_name || null;

        const liability = liabilitiesMap.get(a.account_id);
        const nextPaymentDueDate = liability?.nextPaymentDueDate || existing?.next_payment_due_date || null;
        const nextPaymentAmount =
          liability?.nextPaymentAmount !== undefined ? liability.nextPaymentAmount : (existing?.next_payment_amount ?? null);
        const lastPaymentAmount =
          liability?.lastPaymentAmount !== undefined ? liability.lastPaymentAmount : (existing?.last_payment_amount ?? null);
        const lastPaymentDate =
          liability?.lastPaymentDate !== undefined ? liability.lastPaymentDate : (existing?.last_payment_date ?? null);
        const minimumPaymentAmount =
          liability?.minimumPaymentAmount !== undefined ? liability.minimumPaymentAmount : (existing?.minimum_payment_amount ?? null);

        return {
          id: existing ? existing.id : a.account_id,
          plaid_account_id: a.account_id,
          user_id: userId,
          item_id: link.id,
          name: resolvedName,
          official_name: resolvedOfficialName,
          mask: a.mask || null,
          type: a.type,
          subtype: a.subtype || null,
          current_balance: a.balances.current ?? 0,
          available_balance: a.balances.available ?? null,
          limit_amount: a.balances.limit ?? null,
          iso_currency_code: a.balances.iso_currency_code || "USD",
          color_gradient: existing?.color_gradient || null,
          next_payment_due_date: nextPaymentDueDate,
          next_payment_amount: nextPaymentAmount,
          last_payment_amount: lastPaymentAmount,
          last_payment_date: lastPaymentDate,
          minimum_payment_amount: minimumPaymentAmount,
        };
      });
      await this.repository.saveAccounts(updatedAccounts);
      accountsCount = updatedAccounts.length;
      anySuccess = true;

      // Sync bills for accounts with accurate due dates from liabilities
      if (liabilitiesMap.size > 0) {
        for (const updatedAcc of updatedAccounts) {
          const rawPlaidId = updatedAcc.plaid_account_id;
          const liability = liabilitiesMap.get(rawPlaidId);
          if (liability && liability.nextPaymentDueDate) {
            const targetMonth = liability.nextPaymentDueDate.slice(0, 7);
            const existingBills = await this.repository.getBills(userId, targetMonth);
            const existingBill = existingBills.find(
              (b) => b.accountId === updatedAcc.id && (b.dueDate === liability.nextPaymentDueDate || b.dueDateOverride)
            );

            // If bill exists and user explicitly overrode status, respect it
            if (existingBill?.isPaidOverridden) {
              continue;
            }

            await this.repository.upsertBill(
              this.buildLiabilityBillInput(
                userId,
                updatedAcc,
                liability,
                liability.nextPaymentDueDate,
                existingBill
              )
            );
          }
        }
      }
    } catch (err: any) {
      if (isPlaidItemAuthError(err)) {
        authFailure = true;
      }
      console.error(`Error updating balances and liabilities for link ${link.id}:`, err?.message);
    }

    // 2. Sync transactions
    try {
      const syncResult = await this.plaidApi.syncPlaidTransactions(link.access_token, link.sync_cursor);

      const allUpserts = [...syncResult.added, ...syncResult.modified];
      if (allUpserts.length > 0) {
        // Map inbound Plaid account IDs to our internal account IDs
        const currentAccounts = await this.repository.getAccounts({ userId, itemId: link.id });
        const plaidToInternalMap = new Map<string, string>();
        for (const ca of currentAccounts) {
          plaidToInternalMap.set(ca.plaid_account_id, ca.id);
          plaidToInternalMap.set(ca.id, ca.id);
        }

        const validUpserts =
          plaidToInternalMap.size > 0
            ? allUpserts.filter((tx: any) => plaidToInternalMap.has(tx.account_id))
            : allUpserts;
        const transactionsToSave: Omit<Transaction, "created_at" | "updated_at">[] = validUpserts.map((tx: any) => ({
          id: tx.transaction_id,
          account_id: plaidToInternalMap.get(tx.account_id) || tx.account_id,
          amount: tx.amount,
          date: tx.date,
          authorized_date: tx.authorized_date || null,
          name: resolveIngestedTransactionName(tx),
          merchant_name: tx.merchant_name || null,
          category: tx.personal_finance_category?.primary || tx.category?.[0] || "General",
          category_detailed: tx.personal_finance_category?.detailed || tx.category?.join(", ") || null,
          pending: Boolean(tx.pending),
          payment_channel: tx.payment_channel || null,
          iso_currency_code: tx.iso_currency_code || "USD",
          notes: null,
        }));
        await this.repository.upsertTransactions(transactionsToSave);
      }

      if (syncResult.removed.length > 0) {
        await this.repository.deleteTransactions(syncResult.removed.map((r: any) => r.transaction_id));
      }

      if (syncResult.nextCursor) {
        await this.repository.updatePlaidLinkCursor(link.id, syncResult.nextCursor);
      }

      addedCount = syncResult.added.length;
      modifiedCount = syncResult.modified.length;
      removedCount = syncResult.removed.length;
      anySuccess = true;
    } catch (err: any) {
      if (isPlaidItemAuthError(err)) {
        authFailure = true;
      }
      console.error(`Error syncing transactions for link ${link.id}:`, err?.message);
    }

    if (authFailure) {
      await this.repository.updatePlaidLinkStatus(link.id, "error");
    } else if (anySuccess && link.status !== "good") {
      await this.repository.updatePlaidLinkStatus(link.id, "good");
    }

    return {
      added: addedCount,
      modified: modifiedCount,
      removed: removedCount,
      accountsCount,
    };
  }

  /**
   * Exchanges a public token, establishes a new Plaid Link, persists accounts with color palettes, and runs initial sync.
   */
  async exchangeAndLinkAccount(
    userId: string,
    params: ExchangeAndLinkParams
  ): Promise<ExchangeAndLinkResult> {
    const { publicToken, institution } = params;

    // 1. Exchange public token for access token
    const exchangeData = await this.plaidApi.exchangePlaidPublicToken(publicToken);
    const accessToken = exchangeData.access_token;
    const itemId = exchangeData.item_id;

    // 2. Query existing accounts and links for signature matching on reconnect
    const existingLinks = await this.repository.getPlaidLinks(userId);
    const existingAccounts = await this.repository.getAccounts({ userId });

    const duplicateLink = existingLinks.find(
      (link) =>
        (institution?.institution_id && link.institution_id === institution.institution_id) ||
        (institution?.name && link.institution_name === institution.name)
    );

    if (duplicateLink) {
      console.log(`[Plaid Link] Reconnecting existing institution: ${institution?.name || duplicateLink.id}. Overriding previous connection.`);
      if (duplicateLink.access_token && duplicateLink.access_token !== "access-demo-token") {
        try {
          await this.plaidApi.removePlaidItem(duplicateLink.access_token);
        } catch (err: any) {
          console.warn(
            `[Plaid Link] Failed to remove replaced item ${duplicateLink.item_id} on Plaid:`,
            err?.message || err
          );
        }
      }
      await this.repository.deletePlaidLink(duplicateLink.id, userId);
    }

    // 3. Save Plaid Link to DB
    const plaidLink = await this.repository.savePlaidLink({
      id: `item_${itemId}`,
      item_id: itemId,
      access_token: accessToken,
      institution_id: institution?.institution_id || null,
      institution_name: institution?.name || "Connected Bank",
      sync_cursor: null,
      status: "good",
      user_id: userId,
    });

    // 4. Fetch accounts, liabilities, and map styles
    let liabilitiesMap = new Map<string, NormalizedAccountLiability>();
    if (this.plaidApi.fetchPlaidLiabilities) {
      try {
        const liabilitiesData = await this.plaidApi.fetchPlaidLiabilities(accessToken);
        liabilitiesMap = extractNormalizedLiabilities(liabilitiesData?.liabilities);
      } catch (err: any) {
        console.log(`Liabilities not available for new link ${plaidLink.id}:`, err?.message);
      }
    }

    const accountsData = await this.plaidApi.fetchPlaidAccounts(accessToken);
    const existingAccountMap = new Map<string, Account>();
    for (const ea of existingAccounts) {
      existingAccountMap.set(ea.id, ea);
      existingAccountMap.set(ea.plaid_account_id, ea);
    }
    const matchedAccountIds = new Set<string>();

    const accountsToSave: Omit<Account, "created_at" | "updated_at">[] = accountsData.accounts.map((a: any, idx: number) => {
      const accountType = (a.type || "").toLowerCase();
      const subtype = (a.subtype || "").toLowerCase();
      const mask = a.mask || null;

      // Inbound Account Signature Matching:
      // Match by same userId, same institution, same mask (last 4 digits), and same type/subtype.
      let matchedExisting: Account | undefined = undefined;

      // Direct ID or Plaid account ID match first
      if (existingAccountMap.has(a.account_id)) {
        matchedExisting = existingAccountMap.get(a.account_id);
      }

      // Signature matching if no direct ID match
      if (!matchedExisting && mask) {
        matchedExisting = existingAccounts.find((ea) => {
          if (matchedAccountIds.has(ea.id)) return false;

          // Institution matching:
          // The account must belong to the institution being reconnected (via duplicateLink or institution metadata)
          let instMatches = false;
          if (duplicateLink) {
            instMatches = ea.item_id === duplicateLink.id || ea.item_id === duplicateLink.item_id;
          } else {
            const eaLink = existingLinks.find((l) => l.id === ea.item_id || l.item_id === ea.item_id);
            if (eaLink) {
              instMatches = Boolean(
                (institution?.institution_id && eaLink.institution_id === institution.institution_id) ||
                (institution?.name && eaLink.institution_name === institution.name)
              );
            }
          }

          const maskMatches = ea.mask === mask;
          const typeMatches = ea.type.toLowerCase() === accountType;
          const subtypeMatches =
            (!ea.subtype && !subtype) ||
            (ea.subtype && subtype && ea.subtype.toLowerCase() === subtype);

          return instMatches && maskMatches && typeMatches && subtypeMatches;
        });
      }

      if (matchedExisting) {
        matchedAccountIds.add(matchedExisting.id);
      }

      let gradient = matchedExisting?.color_gradient || "from-cyan-400 via-teal-500 to-emerald-500";

      if (!matchedExisting?.color_gradient) {
        if (accountType === "depository") {
          gradient = "from-emerald-400 via-teal-500 to-cyan-600";
        } else if (accountType === "investment") {
          gradient = "from-blue-500 via-indigo-600 to-violet-700";
        } else if (accountType === "loan") {
          if (subtype.includes("mortgage") || a.name.toLowerCase().includes("mortgage")) {
            gradient = "from-rose-600 via-red-600 to-orange-700";
          } else {
            gradient = "from-orange-500 via-amber-600 to-stone-700";
          }
        } else {
          const creditGradients = [
            "from-cyan-400 via-teal-500 to-emerald-500",
            "from-amber-400 via-orange-500 to-rose-500",
            "from-purple-500 via-indigo-500 to-blue-600",
            "from-pink-500 via-rose-500 to-yellow-400",
          ];
          gradient = creditGradients[idx % creditGradients.length];
        }
      }

      const liability = liabilitiesMap.get(a.account_id);
      const isCustomName = Boolean(matchedExisting && matchedExisting.name && matchedExisting.name !== a.name);
      const resolvedName = matchedExisting?.name || a.name;
      const resolvedOfficialName = isCustomName
        ? matchedExisting?.official_name || matchedExisting?.name || a.official_name || null
        : matchedExisting?.official_name || a.official_name || null;

      const nextPaymentDueDate =
        liability?.nextPaymentDueDate || matchedExisting?.next_payment_due_date || null;
      const nextPaymentAmount =
        liability?.nextPaymentAmount !== undefined ? liability.nextPaymentAmount : (matchedExisting?.next_payment_amount ?? null);
      const lastPaymentAmount =
        liability?.lastPaymentAmount !== undefined ? liability.lastPaymentAmount : (matchedExisting?.last_payment_amount ?? null);
      const lastPaymentDate =
        liability?.lastPaymentDate !== undefined ? liability.lastPaymentDate : (matchedExisting?.last_payment_date ?? null);
      const minimumPaymentAmount =
        liability?.minimumPaymentAmount !== undefined ? liability.minimumPaymentAmount : (matchedExisting?.minimum_payment_amount ?? null);

      // Preserve stable account identity (Account.id) when matched, or generate a new internal cuid
      const resolvedId = matchedExisting ? matchedExisting.id : generateStableAccountId();

      return {
        id: resolvedId,
        plaid_account_id: a.account_id,
        user_id: userId,
        item_id: plaidLink.id,
        name: resolvedName,
        official_name: resolvedOfficialName,
        mask: mask,
        type: a.type,
        subtype: a.subtype || null,
        current_balance: a.balances.current ?? 0,
        available_balance: a.balances.available ?? null,
        limit_amount: a.balances.limit ?? null,
        iso_currency_code: a.balances.iso_currency_code || "USD",
        color_gradient: gradient,
        next_payment_due_date: nextPaymentDueDate,
        next_payment_amount: nextPaymentAmount,
        last_payment_amount: lastPaymentAmount,
        last_payment_date: lastPaymentDate,
        minimum_payment_amount: minimumPaymentAmount,
      };
    });

    await this.repository.saveAccounts(accountsToSave);

    // Initial bill generation for newly linked liabilities
    if (liabilitiesMap.size > 0) {
      for (const acc of accountsToSave) {
        // Look up by Plaid's external account ID
        const liability = liabilitiesMap.get(acc.plaid_account_id);
        if (liability && liability.nextPaymentDueDate) {
          const existingBills = await this.repository.getBills(userId, liability.nextPaymentDueDate.slice(0, 7));
          const existingBill = existingBills.find((b) => b.accountId === acc.id);
          if (existingBill?.dueDateOverride || existingBill?.isPaidOverridden) {
            continue;
          }

          await this.repository.upsertBill(
            this.buildLiabilityBillInput(
              userId,
              acc,
              liability,
              liability.nextPaymentDueDate,
              existingBill
            )
          );
        }
      }
    }

    // 5. Initial transaction sync
    const syncRes = await this.plaidApi.syncPlaidTransactions(accessToken, null);

    if (syncRes.added.length > 0 || syncRes.modified.length > 0) {
      // Map inbound Plaid account IDs to resolved account IDs (for matched accounts)
      const plaidToResolvedAccountId = new Map<string, string>();
      for (const acc of accountsToSave) {
        plaidToResolvedAccountId.set(acc.plaid_account_id, acc.id);
      }

      const rawTx = [...syncRes.added, ...syncRes.modified];
      const allTx =
        plaidToResolvedAccountId.size > 0
          ? rawTx.filter((tx: any) => plaidToResolvedAccountId.has(tx.account_id))
          : rawTx;
      const transactionsToSave: Omit<Transaction, "created_at" | "updated_at">[] = allTx.map((tx: any) => ({
        id: tx.transaction_id,
        account_id: plaidToResolvedAccountId.get(tx.account_id) || tx.account_id,
        amount: tx.amount,
        date: tx.date,
        authorized_date: tx.authorized_date || null,
        name: resolveIngestedTransactionName(tx),
        merchant_name: tx.merchant_name || null,
        category: tx.personal_finance_category?.primary || tx.category?.[0] || "General",
        category_detailed: tx.personal_finance_category?.detailed || tx.category?.join(", ") || null,
        pending: Boolean(tx.pending),
        payment_channel: tx.payment_channel || null,
        iso_currency_code: tx.iso_currency_code || "USD",
        notes: null,
      }));

      await this.repository.upsertTransactions(transactionsToSave);
    }

    if (syncRes.nextCursor) {
      await this.repository.updatePlaidLinkCursor(plaidLink.id, syncRes.nextCursor);
    }

    // 6. Evaluate card benefits (including welcome offer eligibility) on initial account link/sync
    try {
      await this.getBenefits().checkAndReloadUserBenefits(userId);
    } catch (err: any) {
      console.error("Error evaluating benefits after Plaid link:", err?.message);
    }

    screenCache.invalidateUser(userId);

    return {
      success: true,
      linkId: plaidLink.id,
      itemId: plaidLink.id,
      accountsCount: accountsToSave.length,
      syncedTransactions: syncRes.added.length,
    };
  }

  /**
   * Builds an UpsertBillInput from Plaid liability data, auto-marking <= $0 balance bills as paid
   * while allowing bills that later increase above $0 to revert to unpaid unless overridden.
   */
  private buildLiabilityBillInput(
    userId: string,
    account: Omit<Account, "created_at" | "updated_at">,
    liability: NormalizedAccountLiability,
    nextPaymentDueDate: string,
    existingBill?: Bill
  ): UpsertBillInput {
    const statementAmount =
      typeof liability.nextPaymentAmount === "number"
        ? liability.nextPaymentAmount
        : typeof liability.lastStatementBalance === "number"
        ? liability.lastStatementBalance
        : typeof liability.minimumPaymentAmount === "number"
        ? liability.minimumPaymentAmount
        : account.current_balance;

    const minimumAmountDue =
      typeof liability.minimumPaymentAmount === "number"
        ? liability.minimumPaymentAmount
        : typeof liability.nextPaymentAmount === "number"
        ? liability.nextPaymentAmount
        : deriveMinimumPayment(account.type, statementAmount);

    const wasAutoZeroPaid = Boolean(
      existingBill?.isPaid &&
        !existingBill.isPaidOverridden &&
        existingBill.statementAmount <= 0 &&
        (!existingBill.paidTransactionIds || existingBill.paidTransactionIds.length === 0)
    );
    const isPaid =
      statementAmount <= 0
        ? true
        : wasAutoZeroPaid
        ? false
        : (existingBill?.isPaid ?? false);
    const paidDate = isPaid
      ? (existingBill?.paidDate ?? (statementAmount <= 0 ? nextPaymentDueDate : null))
      : null;

    return {
      id: existingBill?.id,
      userId,
      accountId: account.id,
      name: account.official_name || account.name,
      statementAmount,
      minimumAmountDue,
      dueDate: nextPaymentDueDate,
      dueDateOverride: existingBill?.dueDateOverride ?? null,
      isPaid,
      paidDate,
      isPaidOverridden: false,
      autoPayEnabled: existingBill?.autoPayEnabled ?? false,
      category: account.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
      notes: existingBill?.notes || null,
    };
  }

  /**
   * Initializes a Plaid link token for creating a new link or updating an existing link (Update Mode).
   */
  async createLinkToken(userId: string, linkId?: string) {
    if (linkId) {
      const existing = await this.repository.getPlaidLink(linkId, userId);
      if (!existing) {
        throw new NotFoundError("Plaid link not found");
      }
      if (existing.access_token === "access-demo-token") {
        throw new ValidationError("Demo link cannot be updated via Plaid Link");
      }
      return this.plaidApi.createPlaidLinkToken(userId, {
        accessToken: existing.access_token,
      });
    }
    return this.plaidApi.createPlaidLinkToken(userId);
  }

  /**
   * Completes a Plaid Link Update Mode session by refreshing accounts/transactions and marking the link healthy.
   */
  async completeLinkUpdate(userId: string, linkId: string): Promise<UpdateLinkResult> {
    const link = await this.repository.getPlaidLink(linkId, userId);
    if (!link) {
      throw new NotFoundError("Plaid link not found");
    }
    if (link.access_token === "access-demo-token") {
      throw new ValidationError("Demo link cannot be updated via Plaid Link");
    }

    const syncRes = await this.syncSingleLink(userId, link);
    await this.repository.updatePlaidLinkStatus(link.id, "good");

    try {
      await this.getBenefits().checkAndReloadUserBenefits(userId);
    } catch (err: any) {
      console.error("Error evaluating benefits after Plaid update mode:", err?.message);
    }

    screenCache.invalidateUser(userId);

    return {
      success: true,
      linkId: link.id,
      itemId: link.item_id,
      accountsCount: syncRes.accountsCount,
      synced: {
        added: syncRes.added,
        modified: syncRes.modified,
        removed: syncRes.removed,
      },
    };
  }

  /**
   * Lists connected Plaid links for a user without exposing access tokens.
   */
  async getUserLinks(userId: string): Promise<PublicPlaidLinkSummary[]> {
    const links = await this.repository.getPlaidLinks(userId);
    return links.map((l) => ({
      id: l.id,
      item_id: l.item_id,
      institution_id: l.institution_id,
      institution_name: l.institution_name,
      status: l.status,
      is_demo: l.access_token === "access-demo-token",
      created_at: l.created_at,
      updated_at: l.updated_at,
    }));
  }

  /**
   * Removes an Item from Plaid via /item/remove and deletes its local PlaidLink and accounts.
   */
  async disconnectLink(userId: string, linkId: string): Promise<{ success: boolean; linkId: string; itemId: string }> {
    const link = await this.repository.getPlaidLink(linkId, userId);
    if (!link) {
      throw new NotFoundError("Plaid link not found");
    }

    if (link.access_token && link.access_token !== "access-demo-token") {
      try {
        await this.plaidApi.removePlaidItem(link.access_token);
      } catch (err) {
        if (!isPlaidItemGoneError(err)) {
          throw err;
        }
        console.warn(`[Plaid Link] Item ${link.item_id} was already removed or invalid on Plaid; cleaning up DB.`);
      }
    }

    await this.repository.deletePlaidLink(link.id, userId);
    screenCache.invalidateUser(userId);

    return {
      success: true,
      linkId: link.id,
      itemId: link.item_id,
    };
  }
}

export const plaidService = new PlaidService();
