import type { Account } from "@/domains/accounts/models/Account";
import type { Transaction } from "@/domains/transactions/models/Transaction";
import type { PlaidRepositoryPort } from "../ports/PlaidRepositoryPort";
import { PrismaPlaidAdapter } from "../adapters/PrismaPlaidAdapter";
import {
  PlaidCredentials,
  syncPlaidTransactions,
  fetchPlaidAccounts,
  fetchPlaidLiabilities,
  extractNormalizedLiabilities,
  NormalizedAccountLiability,
  exchangePlaidPublicToken,
  createPlaidLinkToken,
  verifyPlaidCredentials,
  getPlaidConfig,
  isServerPlaidConfigured,
  setPlaidRuntimeCredentials,
  persistPlaidEnv,
} from "@/lib/plaid";
import { benefitsService as defaultBenefitsService, BenefitsService } from "@/domains/benefits/services/BenefitsService";
import { deriveMinimumPayment } from "@/domains/bills/services/BillsService";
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
  credentials: PlaidCredentials;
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

export interface PlaidConfigSummary {
  serverConfigured: boolean;
  clientId: string;
  maskedClientId: string;
  environment: string;
  hasSecret: boolean;
}

export interface ConfigureCredentialsOptions {
  clientId: string;
  secret: string;
  environment?: string;
  skipVerification?: boolean;
  persistToLocalEnv?: boolean;
}

export interface PlaidApiAdapter {
  fetchPlaidAccounts: (accessToken: string, credentials: PlaidCredentials) => Promise<any>;
  fetchPlaidLiabilities?: (accessToken: string, credentials: PlaidCredentials) => Promise<any>;
  syncPlaidTransactions: (accessToken: string, cursor: string | null, credentials: PlaidCredentials) => Promise<any>;
  exchangePlaidPublicToken: (publicToken: string, credentials: PlaidCredentials) => Promise<{ access_token: string; item_id: string }>;
  createPlaidLinkToken: (userId: string, credentials: PlaidCredentials) => Promise<{ link_token: string; expiration: string }>;
  verifyPlaidCredentials: (clientId: string, secret: string, env?: string) => Promise<any>;
  getPlaidConfig: () => PlaidCredentials;
  isServerPlaidConfigured: () => boolean;
  setPlaidRuntimeCredentials: (clientId: string, secret: string, env: string) => void;
  persistPlaidEnv: (clientId: string, secret: string, env: string) => void;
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
      verifyPlaidCredentials,
      getPlaidConfig,
      isServerPlaidConfigured,
      setPlaidRuntimeCredentials,
      persistPlaidEnv,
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
  async syncUserData(userId: string, credentials: PlaidCredentials): Promise<SyncUserDataResult> {
    const allLinks = await this.repository.getPlaidLinks(userId);
    const links = allLinks.filter(
      (link) => !link.client_id || link.client_id === credentials.clientId
    );

    if (links.length === 0) {
      let benefitsCheck = { checked: true, reloaded: false, reloadedAccountIds: [] as string[] };
      try {
        benefitsCheck = await this.getBenefits().checkAndReloadUserBenefits(userId);
      } catch (err: any) {
        console.error("Error checking/reloading benefits when no links to sync:", err?.message);
      }

      return {
        success: true,
        message: "No connected accounts to sync for this Plaid configuration.",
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

      // 1. Update balances and liabilities
      let liabilitiesMap = new Map<string, NormalizedAccountLiability>();
      if (this.plaidApi.fetchPlaidLiabilities) {
        try {
          const liabilitiesData = await this.plaidApi.fetchPlaidLiabilities(link.access_token, credentials);
          liabilitiesMap = extractNormalizedLiabilities(liabilitiesData?.liabilities);
        } catch (err: any) {
          // Liabilities product may not be supported by the item or institution (e.g. depository-only banks)
          console.log(`Liabilities not available for link ${link.id}:`, err?.message);
        }
      }

      try {
        const accountsData = await this.plaidApi.fetchPlaidAccounts(link.access_token, credentials);
        const existingAccounts = await this.repository.getAccounts({ userId, itemId: link.id });
        const existingMap = new Map(
          existingAccounts.map((ea) => [ea.plaid_account_id || ea.id, ea])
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

        // Sync bills for accounts with accurate due dates from liabilities
        if (liabilitiesMap.size > 0) {
          for (const updatedAcc of updatedAccounts) {
            const rawPlaidId = updatedAcc.plaid_account_id || updatedAcc.id;
            const liability = liabilitiesMap.get(rawPlaidId) || liabilitiesMap.get(updatedAcc.id);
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

              // Preserve manual due date override if set
              const dueDateOverride = existingBill?.dueDateOverride ?? null;

              const statementAmount =
                typeof liability.nextPaymentAmount === "number"
                  ? liability.nextPaymentAmount
                  : typeof liability.lastStatementBalance === "number"
                  ? liability.lastStatementBalance
                  : typeof liability.minimumPaymentAmount === "number"
                  ? liability.minimumPaymentAmount
                  : updatedAcc.current_balance;

              const minimumAmountDue =
                typeof liability.minimumPaymentAmount === "number"
                  ? liability.minimumPaymentAmount
                  : typeof liability.nextPaymentAmount === "number"
                  ? liability.nextPaymentAmount
                  : deriveMinimumPayment(updatedAcc.type, statementAmount);

              await this.repository.upsertBill({
                id: existingBill?.id,
                userId,
                accountId: updatedAcc.id,
                name: updatedAcc.official_name || updatedAcc.name,
                statementAmount,
                minimumAmountDue,
                dueDate: liability.nextPaymentDueDate,
                dueDateOverride,
                isPaid: existingBill?.isPaid ?? false,
                paidDate: existingBill?.paidDate ?? null,
                isPaidOverridden: false,
                autoPayEnabled: existingBill?.autoPayEnabled ?? false,
                category: updatedAcc.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
                notes: existingBill?.notes || null,
              });
            }
          }
        }
      } catch (err: any) {
        console.error(`Error updating balances and liabilities for link ${link.id}:`, err?.message);
      }

      // 2. Sync transactions
      try {
        const syncResult = await this.plaidApi.syncPlaidTransactions(link.access_token, link.sync_cursor, credentials);

        const allUpserts = [...syncResult.added, ...syncResult.modified];
        if (allUpserts.length > 0) {
          // Map inbound Plaid account IDs to our internal account IDs
          const currentAccounts = await this.repository.getAccounts({ userId, itemId: link.id });
          const plaidToInternalMap = new Map<string, string>();
          for (const ca of currentAccounts) {
            if (ca.plaid_account_id) {
              plaidToInternalMap.set(ca.plaid_account_id, ca.id);
            }
            plaidToInternalMap.set(ca.id, ca.id);
          }

          const transactionsToSave: Omit<Transaction, "created_at" | "updated_at">[] = allUpserts.map((tx: any) => ({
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

        totalAdded += syncResult.added.length;
        totalModified += syncResult.modified.length;
        totalRemoved += syncResult.removed.length;
      } catch (err: any) {
        console.error(`Error syncing transactions for link ${link.id}:`, err?.message);
      }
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

  /**
   * Exchanges a public token, establishes a new Plaid Link, persists accounts with color palettes, and runs initial sync.
   */
  async exchangeAndLinkAccount(
    userId: string,
    params: ExchangeAndLinkParams
  ): Promise<ExchangeAndLinkResult> {
    const { publicToken, institution, credentials } = params;

    // 1. Exchange public token for access token
    const exchangeData = await this.plaidApi.exchangePlaidPublicToken(publicToken, credentials);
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
      client_id: credentials.clientId,
      user_id: userId,
    });

    // 4. Fetch accounts, liabilities, and map styles
    let liabilitiesMap = new Map<string, NormalizedAccountLiability>();
    if (this.plaidApi.fetchPlaidLiabilities) {
      try {
        const liabilitiesData = await this.plaidApi.fetchPlaidLiabilities(accessToken, credentials);
        liabilitiesMap = extractNormalizedLiabilities(liabilitiesData?.liabilities);
      } catch (err: any) {
        console.log(`Liabilities not available for new link ${plaidLink.id}:`, err?.message);
      }
    }

    const accountsData = await this.plaidApi.fetchPlaidAccounts(accessToken, credentials);
    const existingAccountMap = new Map<string, Account>();
    for (const ea of existingAccounts) {
      existingAccountMap.set(ea.id, ea);
      if (ea.plaid_account_id) {
        existingAccountMap.set(ea.plaid_account_id, ea);
      }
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
        // Look up by Plaid's external account ID, falling back to internal ID only for legacy data
        const plaidAccountId = acc.plaid_account_id || acc.id;
        const liability = liabilitiesMap.get(plaidAccountId) || liabilitiesMap.get(acc.id);
        if (liability && liability.nextPaymentDueDate) {
          const existingBills = await this.repository.getBills(userId, liability.nextPaymentDueDate.slice(0, 7));
          const existingBill = existingBills.find((b) => b.accountId === acc.id);
          if (existingBill?.dueDateOverride) {
            continue;
          }

          const statementAmount =
            typeof liability.nextPaymentAmount === "number"
              ? liability.nextPaymentAmount
              : typeof liability.lastStatementBalance === "number"
              ? liability.lastStatementBalance
              : typeof liability.minimumPaymentAmount === "number"
              ? liability.minimumPaymentAmount
              : acc.current_balance;

          const minimumAmountDue =
            typeof liability.minimumPaymentAmount === "number"
              ? liability.minimumPaymentAmount
              : typeof liability.nextPaymentAmount === "number"
              ? liability.nextPaymentAmount
              : deriveMinimumPayment(acc.type, statementAmount);

          await this.repository.upsertBill({
            id: existingBill?.id,
            userId,
            accountId: acc.id,
            name: acc.official_name || acc.name,
            statementAmount,
            minimumAmountDue,
            dueDate: liability.nextPaymentDueDate,
            dueDateOverride: null,
            isPaid: existingBill?.isPaid ?? false,
            category: acc.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
          });
        }
      }
    }

    // 5. Initial transaction sync
    const syncRes = await this.plaidApi.syncPlaidTransactions(accessToken, null, credentials);

    if (syncRes.added.length > 0 || syncRes.modified.length > 0) {
      // Map inbound Plaid account IDs to resolved account IDs (for matched accounts)
      const plaidToResolvedAccountId = new Map<string, string>();
      for (const rawAcc of accountsData.accounts) {
        const savedAcc = accountsToSave.find((s) => s.plaid_account_id === rawAcc.account_id);
        if (savedAcc) {
          plaidToResolvedAccountId.set(rawAcc.account_id, savedAcc.id);
        }
      }

      const allTx = [...syncRes.added, ...syncRes.modified];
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
   * Initializes a Plaid link token for the client.
   */
  async createLinkToken(userId: string, credentials: PlaidCredentials) {
    return this.plaidApi.createPlaidLinkToken(userId, credentials);
  }

  /**
   * Formats a summary of the current Plaid environment and masked client ID for display.
   */
  getPlaidConfigSummary(): PlaidConfigSummary {
    const isServerConfigured = this.plaidApi.isServerPlaidConfigured();
    const config = this.plaidApi.getPlaidConfig();
    const hasSecret = Boolean(config.secret && config.secret.trim());

    let maskedClientId = "";
    if (config.clientId) {
      if (config.clientId.length > 8) {
        maskedClientId = `${config.clientId.slice(0, 4)}...${config.clientId.slice(-4)}`;
      } else {
        maskedClientId = config.clientId;
      }
    }

    return {
      serverConfigured: isServerConfigured,
      clientId: isServerConfigured ? config.clientId : "",
      maskedClientId: isServerConfigured ? maskedClientId : "",
      environment: config.env || "sandbox",
      hasSecret,
    };
  }

  /**
   * Validates and verifies Plaid credentials, and optionally saves them to runtime / env.
   */
  async configureCredentials(options: ConfigureCredentialsOptions): Promise<{
    success: boolean;
    isConfigured: boolean;
    environment: string;
    message: string;
  }> {
    const clientId = (options.clientId || "").trim();
    const secret = (options.secret || "").trim();
    const environment = (options.environment || "sandbox").trim().toLowerCase();
    const skipVerification = Boolean(options.skipVerification);
    const persistToEnv = Boolean(options.persistToLocalEnv);

    if (!clientId) {
      throw new Error("Plaid Client ID is required.");
    }

    if (!secret) {
      throw new Error("Plaid Secret is required.");
    }

    const validEnvs = ["sandbox", "development", "production"];
    if (!validEnvs.includes(environment)) {
      throw new Error(`Invalid environment '${environment}'. Must be one of: ${validEnvs.join(", ")}`);
    }

    if (!skipVerification) {
      await this.plaidApi.verifyPlaidCredentials(clientId, secret, environment);
    }

    if (persistToEnv) {
      try {
        this.plaidApi.setPlaidRuntimeCredentials(clientId, secret, environment);
        this.plaidApi.persistPlaidEnv(clientId, secret, environment);
      } catch (persistErr) {
        console.warn("Could not write to .env.local file:", persistErr);
      }
    }

    return {
      success: true,
      isConfigured: true,
      environment,
      message: "Plaid credentials verified successfully!",
    };
  }
}

export const plaidService = new PlaidService();
