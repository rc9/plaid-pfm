import type {
  AccountBenefitStateRecord,
  UpsertAccountBenefitStateInput,
  AccountBenefitPeriodSnapshotRecord,
  UpsertAccountBenefitPeriodSnapshotInput,
  Transaction,
} from "@/lib/db/types";
import type { BenefitRepositoryPort } from "../ports/BenefitRepositoryPort";
import { PrismaBenefitAdapter } from "../adapters/PrismaBenefitAdapter";
import { matchCardConfig } from "@/lib/benefits/config";
import {
  BenefitPeriod,
  BenefitStatus,
  BenefitType,
  CreditType,
  TERMINAL_BENEFIT_STATUSES,
} from "@/lib/benefits/constants";
import {
  calculatePeriodWindow,
  calculatePreviousPeriodWindows,
  evaluateWelcomeOfferEligibility,
  transactionMatchesCriteria,
  shouldReloadBenefitsForAccount,
  BenefitStateTimestamp,
  LatestTransactionTimestamp,
} from "@/lib/benefits/evaluator";
import {
  EvaluatedBenefit,
  EvaluatedCardBenefits,
  BenefitsDashboardData,
} from "@/lib/benefits/types";
import { getCategoryMeta } from "@/lib/categories";
import { screenCache } from "@/lib/cache/screen-cache";
import { withSpan } from "@/lib/tracing";

const BENEFITS_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export class BenefitsService {
  constructor(private readonly repository: BenefitRepositoryPort = new PrismaBenefitAdapter()) {}

  /**
   * Evaluates credit card benefits for a single account and persists results into DB.
   */
  async evaluateAccountBenefits(
    account: {
      id: string;
      name: string;
      officialName?: string | null;
      type?: string | null;
      subtype?: string | null;
      createdAt: Date | string;
      lastPaymentDate?: string | null;
    },
    now: Date = new Date(),
    options?: {
      onlyBenefitIds?: Set<string>;
      existingStates?: AccountBenefitStateRecord[];
    }
  ): Promise<void> {
    return withSpan(
      "benefits.evaluate_account",
      async (accountSpan) => {
        if (account.type !== undefined && account.type !== null) {
          const type = account.type.toLowerCase();
          const subtype = (account.subtype || "").toLowerCase();
          if (type !== "credit" && subtype !== "credit card") {
            accountSpan.setAttribute("benefits.skipped_reason", "not_credit_card");
            return;
          }
        }

        const cardConfig = matchCardConfig(account.name, account.officialName);
        if (!cardConfig || cardConfig.benefits.length === 0) {
          accountSpan.setAttribute("benefits.skipped_reason", "no_matching_config");
          return;
        }

        const rulesToEvaluate = options?.onlyBenefitIds
          ? cardConfig.benefits.filter((rule) => options.onlyBenefitIds!.has(rule.id))
          : cardConfig.benefits;

        if (rulesToEvaluate.length === 0) {
          accountSpan.setAttribute("benefits.skipped_reason", "no_rules_to_evaluate");
          return;
        }

        accountSpan.setAttribute("card.name", cardConfig.name);
        accountSpan.setAttribute("card.id", cardConfig.id);
        accountSpan.setAttribute("card.rules_count", rulesToEvaluate.length);

        const accountCreatedAt =
          account.createdAt instanceof Date ? account.createdAt : new Date(account.createdAt);

        const [existingStatesList, accountTxs] = await Promise.all([
          options?.existingStates
            ? Promise.resolve(options.existingStates)
            : this.repository.getAccountBenefitStates(account.id),
          this.repository.getTransactionsForAccount(account.id, {
            orderByDate: "asc",
          }),
        ]);

        const existingStateMap = new Map(existingStatesList.map((s) => [s.benefit_id, s]));
        const txsWithCategory = accountTxs.map((tx) => ({
          tx,
          highLevelCat: getCategoryMeta(tx.category || tx.category_detailed).highLevelCategory,
        }));

        const statesToUpsert: UpsertAccountBenefitStateInput[] = [];
        const snapshotsToUpsert: UpsertAccountBenefitPeriodSnapshotInput[] = [];

        for (const rule of rulesToEvaluate) {
          await withSpan(
            "benefits.evaluate_rule",
            async (ruleSpan) => {
              const existingState = existingStateMap.get(rule.id) || null;
              const isOneTime = rule.period === BenefitPeriod.ONE_TIME;

              if (
                isOneTime &&
                existingState?.status &&
                TERMINAL_BENEFIT_STATUSES.has(existingState.status)
              ) {
                ruleSpan.setAttribute("benefits.skipped_terminal_status", existingState.status);
                return;
              }

              let periodStart: Date;
              let periodEnd: Date;
              let forcedStatus: BenefitStatus | null = null;

              if (isOneTime) {
                const eligibility = evaluateWelcomeOfferEligibility({
                  rule,
                  accountCreatedAt,
                  lastPaymentDate: account.lastPaymentDate,
                  transactions: accountTxs,
                  now,
                });

                periodStart = eligibility.effectiveStartDate;
                periodEnd = eligibility.periodEnd;

                if (existingState) {
                  const existingStart = new Date(existingState.period_start);
                  const existingEnd = new Date(existingState.period_end);
                  if (eligibility.effectiveStartDate.getTime() >= existingStart.getTime()) {
                    periodStart = existingStart;
                    periodEnd = existingEnd;
                  }
                }

                if (!eligibility.eligible) {
                  const isWindowElapsedAfterLink =
                    existingState?.status === BenefitStatus.ACTIVE &&
                    eligibility.reason === "window_elapsed" &&
                    periodEnd.getTime() > accountCreatedAt.getTime();

                  if (!isWindowElapsedAfterLink) {
                    statesToUpsert.push({
                      account_id: account.id,
                      benefit_id: rule.id,
                      period_start: periodStart,
                      period_end: periodEnd,
                      spent_amount: 0,
                      status: BenefitStatus.INELIGIBLE,
                      last_transaction_date_applied:
                        existingState?.last_transaction_date_applied ?? null,
                    });
                    return;
                  }

                  forcedStatus = BenefitStatus.EXPIRED;
                }
              } else {
                const currentWindow = calculatePeriodWindow(rule, accountCreatedAt, now);
                periodStart = currentWindow.periodStart;
                periodEnd = currentWindow.periodEnd;

                if (existingState) {
                  const existingStart = new Date(existingState.period_start);
                  const existingEnd = new Date(existingState.period_end);
                  const isPeriodStillActive =
                    now.getTime() >= existingStart.getTime() &&
                    now.getTime() <= existingEnd.getTime();
                  if (isPeriodStillActive) {
                    periodStart = existingStart;
                    periodEnd = existingEnd;
                  }
                }
              }

              const startIsoDate = periodStart.toISOString().split("T")[0];
              const endIsoDate = periodEnd.toISOString().split("T")[0];

              const periodTxs = txsWithCategory.filter(
                ({ tx }) => tx.date >= startIsoDate && tx.date <= endIsoDate
              );
              ruleSpan.setAttribute("transactions.queried_count", periodTxs.length);

              let totalSpent = 0;
              let maxDate: string | null = null;
              const matchingTxIds: string[] = [];

              for (const { tx, highLevelCat } of periodTxs) {
                const matches = transactionMatchesCriteria(
                  {
                    name: tx.name,
                    merchantName: tx.merchant_name,
                    category: tx.category,
                    categoryDetailed: tx.category_detailed,
                    highLevelCategory: highLevelCat,
                  },
                  rule.criteria
                );

                if (matches) {
                  const isRebate =
                    rule.type === BenefitType.CREDIT &&
                    (rule.creditType === CreditType.REBATE || !rule.creditType);
                  if (isRebate && tx.amount >= 0) continue;
                  if (!isRebate && tx.amount <= 0) continue;
                  const contribution = isRebate ? Math.abs(tx.amount) : tx.amount;
                  totalSpent += contribution;
                  matchingTxIds.push(tx.id);
                  if (!maxDate || tx.date > maxDate) {
                    maxDate = tx.date;
                  }
                  if (totalSpent >= rule.limit) {
                    totalSpent = rule.limit;
                    break;
                  }
                }
              }

              totalSpent = Math.min(rule.limit, Math.max(0, totalSpent));

              const isCompleted = totalSpent >= rule.limit;
              const isExpired =
                forcedStatus === BenefitStatus.EXPIRED || now.getTime() > periodEnd.getTime();
              const status: BenefitStatus = isCompleted
                ? BenefitStatus.COMPLETED
                : isExpired
                ? BenefitStatus.EXPIRED
                : BenefitStatus.ACTIVE;

              statesToUpsert.push({
                account_id: account.id,
                benefit_id: rule.id,
                period_start: periodStart,
                period_end: periodEnd,
                spent_amount: totalSpent,
                status,
                last_transaction_date_applied: maxDate,
              });

              if (
                isOneTime &&
                (status === BenefitStatus.COMPLETED || status === BenefitStatus.EXPIRED)
              ) {
                snapshotsToUpsert.push({
                  account_id: account.id,
                  benefit_id: rule.id,
                  period_label: "Welcome Offer",
                  period_start: periodStart,
                  period_end: periodEnd,
                  spent_amount: totalSpent,
                  status,
                  last_transaction_date_applied: maxDate,
                  matching_transaction_ids: matchingTxIds,
                });
              }
            },
            {
              "account.id": account.id,
              "rule.id": rule.id,
              "rule.name": rule.name,
              "rule.period": rule.period,
            }
          );
        }

        if (statesToUpsert.length > 0) {
          await Promise.all(
            statesToUpsert.map((stateInput) => this.repository.upsertAccountBenefitState(stateInput))
          );
        }

        if (snapshotsToUpsert.length > 0) {
          try {
            await this.repository.saveBenefitPeriodSnapshots(snapshotsToUpsert);
          } catch (err) {
            console.error("Failed to persist welcome offer snapshots during evaluation:", err);
          }
        }
      },
      { "account.id": account.id, "account.name": account.name }
    );
  }

  /**
   * Evaluates benefits for all credit card accounts belonging to a user.
   */
  async evaluateAllUserBenefits(userId: string, now: Date = new Date()): Promise<void> {
    return withSpan(
      "benefits.evaluate_all_user_benefits",
      async (span) => {
        const allAccounts = await this.repository.getAccounts({ userId });
        const creditAccounts = allAccounts.filter((a) => {
          const type = (a.type || "").toLowerCase();
          const subtype = (a.subtype || "").toLowerCase();
          return type === "credit" || subtype === "credit card";
        });

        span.setAttribute("accounts.total_count", allAccounts.length);
        span.setAttribute("accounts.credit_count", creditAccounts.length);

        await Promise.all(
          creditAccounts.map((acc) =>
            this.evaluateAccountBenefits(
              {
                id: acc.id,
                name: acc.name,
                officialName: acc.official_name,
                type: acc.type,
                subtype: acc.subtype,
                createdAt: acc.created_at,
                lastPaymentDate: acc.last_payment_date,
              },
              now
            )
          )
        );

        screenCache.invalidateScreen(userId, "benefits");
      },
      { "user.id": userId }
    );
  }

  /**
   * Ensures every configured benefit for a user's credit card accounts has a persisted
   * AccountBenefitState row. Assumes existing rows are already up-to-date (updated during Plaid re-sync),
   * and ONLY inspects transactions to evaluate & persist rows that do not yet exist.
   */
  async ensureMissingUserBenefitStates(
    userId: string,
    now: Date = new Date()
  ): Promise<{
    checked: boolean;
    populated: boolean;
    populatedAccountIds: string[];
  }> {
    return withSpan(
      "benefits.ensure_missing_user_benefit_states",
      async (span) => {
        const [allAccounts, allUserBenefitStates] = await Promise.all([
          this.repository.getAccounts({ userId }),
          this.repository.getAccountBenefitStatesByUser(userId),
        ]);

        const creditAccounts = allAccounts.filter((a) => {
          const type = (a.type || "").toLowerCase();
          const subtype = (a.subtype || "").toLowerCase();
          return type === "credit" || subtype === "credit card";
        });

        const statesByAccount = new Map<string, AccountBenefitStateRecord[]>();
        for (const state of allUserBenefitStates) {
          const list = statesByAccount.get(state.account_id) || [];
          list.push(state);
          statesByAccount.set(state.account_id, list);
        }

        const accountsWithMissing: Array<{
          acc: (typeof creditAccounts)[number];
          missingBenefitIds: Set<string>;
          existingStates: AccountBenefitStateRecord[];
        }> = [];

        for (const acc of creditAccounts) {
          const cardConfig = matchCardConfig(acc.name, acc.official_name);
          if (!cardConfig || cardConfig.benefits.length === 0) continue;

          const existingStates = statesByAccount.get(acc.id) || [];
          const existingBenefitIds = new Set(existingStates.map((s) => s.benefit_id));
          const missingBenefitIds = new Set<string>();

          for (const rule of cardConfig.benefits) {
            if (!existingBenefitIds.has(rule.id)) {
              missingBenefitIds.add(rule.id);
            }
          }

          if (missingBenefitIds.size > 0) {
            accountsWithMissing.push({ acc, missingBenefitIds, existingStates });
          }
        }

        span.setAttribute("accounts.credit_count", creditAccounts.length);
        span.setAttribute("benefits.missing_accounts_count", accountsWithMissing.length);

        if (accountsWithMissing.length > 0) {
          await Promise.all(
            accountsWithMissing.map(({ acc, missingBenefitIds, existingStates }) =>
              this.evaluateAccountBenefits(
                {
                  id: acc.id,
                  name: acc.name,
                  officialName: acc.official_name,
                  type: acc.type,
                  subtype: acc.subtype,
                  createdAt: acc.created_at,
                  lastPaymentDate: acc.last_payment_date,
                },
                now,
                {
                  onlyBenefitIds: missingBenefitIds,
                  existingStates,
                }
              )
            )
          );

          screenCache.invalidateScreen(userId, "benefits");
          span.setAttribute("benefits.populated", true);
          return {
            checked: true,
            populated: true,
            populatedAccountIds: accountsWithMissing.map((item) => item.acc.id),
          };
        }

        span.setAttribute("benefits.populated", false);
        return {
          checked: true,
          populated: false,
          populatedAccountIds: [],
        };
      },
      { "user.id": userId }
    );
  }

  /**
   * Checks whether any credit card accounts for a user need benefits reloading.
   * Compares the benefit update timestamp to the latest account transaction.
   */
  async checkUserBenefitsNeedReload(
    userId: string,
    now: Date = new Date()
  ): Promise<{
    shouldReload: boolean;
    accountsToReload: Array<{ id: string; name: string }>;
  }> {
    return withSpan(
      "benefits.check_user_benefits_need_reload",
      async (span) => {
        const [allAccounts, allUserBenefitStates] = await Promise.all([
          this.repository.getAccounts({ userId }),
          this.repository.getAccountBenefitStatesByUser(userId),
        ]);

        const creditAccounts = allAccounts.filter((a) => {
          const type = (a.type || "").toLowerCase();
          const subtype = (a.subtype || "").toLowerCase();
          return type === "credit" || subtype === "credit card";
        });

        const statesByAccount = new Map<string, AccountBenefitStateRecord[]>();
        for (const state of allUserBenefitStates) {
          const list = statesByAccount.get(state.account_id) || [];
          list.push(state);
          statesByAccount.set(state.account_id, list);
        }

        const matchedCreditAccounts = creditAccounts.filter((acc) =>
          Boolean(matchCardConfig(acc.name, acc.official_name))
        );

        const accountChecks = await Promise.all(
          matchedCreditAccounts.map(async (acc) => {
            const cardConfig = matchCardConfig(acc.name, acc.official_name)!;
            const states =
              allUserBenefitStates.length > 0
                ? statesByAccount.get(acc.id) || []
                : await this.repository.getAccountBenefitStates(acc.id);

            const existingIds = new Set(states.map((s) => s.benefit_id));
            const hasMissingRuleState = cardConfig.benefits.some((r) => !existingIds.has(r.id));
            if (hasMissingRuleState) {
              return { acc, needsReload: true };
            }

            const oneTimeIds = new Set(
              cardConfig.benefits.filter((r) => r.period === BenefitPeriod.ONE_TIME).map((r) => r.id)
            );
            const latestTx = await this.repository.getLatestTransactionForAccount(acc.id);

            const benefitStateTimestamps: BenefitStateTimestamp[] = states.map((s) => ({
              updatedAt: s.updated_at,
              lastTransactionDateApplied: s.last_transaction_date_applied,
              periodEnd: s.period_end,
              status: s.status ?? BenefitStatus.ACTIVE,
              isOneTime: oneTimeIds.has(s.benefit_id),
            }));

            const latestTxTimestamp: LatestTransactionTimestamp | null = latestTx
              ? {
                  updatedAt: latestTx.updated_at,
                  createdAt: latestTx.created_at,
                  date: latestTx.date,
                }
              : null;

            const needsReload = shouldReloadBenefitsForAccount(
              benefitStateTimestamps,
              latestTxTimestamp,
              now
            );

            return { acc, needsReload };
          })
        );

        const accountsToReload = accountChecks
          .filter((item) => item.needsReload)
          .map(({ acc }) => ({ id: acc.id, name: acc.name }));

        span.setAttribute("benefits.should_reload", accountsToReload.length > 0);
        span.setAttribute("benefits.accounts_to_reload_count", accountsToReload.length);

        return {
          shouldReload: accountsToReload.length > 0,
          accountsToReload,
        };
      },
      { "user.id": userId }
    );
  }

  /**
   * Checks if benefits should be reloaded and runs evaluation when required (used on Plaid re-sync).
   */
  async checkAndReloadUserBenefits(
    userId: string,
    now: Date = new Date()
  ): Promise<{
    checked: boolean;
    reloaded: boolean;
    reloadedAccountIds: string[];
  }> {
    return withSpan(
      "benefits.check_and_reload_user_benefits",
      async (span) => {
        const { shouldReload, accountsToReload } = await this.checkUserBenefitsNeedReload(userId, now);
        span.setAttribute("benefits.should_reload", shouldReload);

        if (shouldReload) {
          const reloadIds = new Set(accountsToReload.map((a) => a.id));
          const allAccounts = await this.repository.getAccounts({ userId });
          const targetAccounts = allAccounts.filter((a) => reloadIds.has(a.id));

          await Promise.all(
            targetAccounts.map((acc) =>
              this.evaluateAccountBenefits(
                {
                  id: acc.id,
                  name: acc.name,
                  officialName: acc.official_name,
                  type: acc.type,
                  subtype: acc.subtype,
                  createdAt: acc.created_at,
                  lastPaymentDate: acc.last_payment_date,
                },
                now
              )
            )
          );

          screenCache.invalidateScreen(userId, "benefits");
          span.setAttribute("benefits.reloaded", true);
          span.setAttribute("benefits.reloaded_accounts_count", accountsToReload.length);
          return {
            checked: true,
            reloaded: true,
            reloadedAccountIds: accountsToReload.map((a) => a.id),
          };
        }
        span.setAttribute("benefits.reloaded", false);
        return {
          checked: true,
          reloaded: false,
          reloadedAccountIds: [],
        };
      },
      { "user.id": userId }
    );
  }

  /**
   * Loads evaluated card benefits for the dashboard UI, formatted to whole dollars.
   */
  async getEvaluatedBenefitsDashboard(
    userId: string,
    now: Date = new Date()
  ): Promise<BenefitsDashboardData> {
    return withSpan(
      "benefits.get_evaluated_benefits_dashboard",
      async (span) => {
        const cached = screenCache.get<BenefitsDashboardData>(userId, "benefits");
        if (cached) {
          span.setAttribute("cache.hit", true);
          return cached;
        }
        span.setAttribute("cache.hit", false);

        const { creditAccounts, statesByAccount, snapshotsByAccount } = await withSpan(
          "benefits.fetch_dashboard_metadata",
          async (metaSpan) => {
            const [allAccounts, allBenefitStates, allSnapshots] = await Promise.all([
              this.repository.getAccounts({ userId }),
              this.repository.getAccountBenefitStatesByUser(userId),
              this.repository.getBenefitPeriodSnapshotsByUser(userId),
            ]);

            const filtered = allAccounts
              .filter((a) => {
                const type = (a.type || "").toLowerCase();
                const subtype = (a.subtype || "").toLowerCase();
                return type === "credit" || subtype === "credit card";
              })
              .sort((a, b) => a.name.localeCompare(b.name));

            metaSpan.setAttribute("accounts.credit_count", filtered.length);
            metaSpan.setAttribute("states.count", allBenefitStates.length);
            metaSpan.setAttribute("snapshots.count", allSnapshots.length);

            const statesMap = new Map<string, AccountBenefitStateRecord[]>();
            for (const state of allBenefitStates) {
              const list = statesMap.get(state.account_id) || [];
              list.push(state);
              statesMap.set(state.account_id, list);
            }

            const snapMap = new Map<string, AccountBenefitPeriodSnapshotRecord[]>();
            for (const snap of allSnapshots) {
              const list = snapMap.get(snap.account_id) || [];
              list.push(snap);
              snapMap.set(snap.account_id, list);
            }

            return {
              creditAccounts: filtered,
              statesByAccount: statesMap,
              snapshotsByAccount: snapMap,
            };
          }
        );

        const matchedAccountConfigs = new Map<string, NonNullable<ReturnType<typeof matchCardConfig>>>();
        for (const acc of creditAccounts) {
          const cardConfig = matchCardConfig(acc.name, acc.official_name);
          if (cardConfig) {
            matchedAccountConfigs.set(acc.id, cardConfig);
          }
        }

        const accountsNeedingTxs: string[] = [];
        for (const [accountId, cardConfig] of matchedAccountConfigs.entries()) {
          const cardStates = statesByAccount.get(accountId) || [];
          const stateMap = new Map(cardStates.map((s) => [s.benefit_id, s]));
          const allIneligible =
            cardConfig.benefits.length > 0 &&
            cardConfig.benefits.every(
              (rule) => stateMap.get(rule.id)?.status === BenefitStatus.INELIGIBLE
            );
          if (!allIneligible) {
            accountsNeedingTxs.push(accountId);
          }
        }

        const txsByAccountId = new Map<string, Transaction[]>();
        if (accountsNeedingTxs.length > 0) {
          const txsResults = await Promise.all(
            accountsNeedingTxs.map(async (accountId) => ({
              accountId,
              txs: await this.repository.getTransactionsForAccount(accountId, {
                orderByDate: "asc",
              }),
            }))
          );
          for (const res of txsResults) {
            txsByAccountId.set(res.accountId, res.txs);
          }
        }

        const evaluatedCards: EvaluatedCardBenefits[] = [];
        const newSnapshotsToSave: UpsertAccountBenefitPeriodSnapshotInput[] = [];

        let grandTotalRealized = 0;
        let grandTotalTarget = 0;
        let grandTotalPreviousRealized = 0;
        let grandTotalPreviousTarget = 0;
        let previousCompletedCount = 0;
        let activePerksCount = 0;
        let completedPerksCount = 0;
        let expiringThisMonthCount = 0;
        let latestSyncDate: string | null = null;
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

        for (const acc of creditAccounts) {
          await withSpan(
            "benefits.process_card_benefits",
            async (cardSpan) => {
              const cardConfig = matchedAccountConfigs.get(acc.id);
              if (!cardConfig) {
                cardSpan.setAttribute("card.matched", false);
                return;
              }
              cardSpan.setAttribute("card.matched", true);
              cardSpan.setAttribute("card.name", cardConfig.name);
              cardSpan.setAttribute("card.id", cardConfig.id);

              const cardStates = statesByAccount.get(acc.id) || [];
              const stateMap = new Map(cardStates.map((s) => [s.benefit_id, s]));

              const accountTxs = txsByAccountId.get(acc.id) || [];
              cardSpan.setAttribute("transactions.count", accountTxs.length);

              const earliestTxDate =
                accountTxs.length > 0 ? new Date(`${accountTxs[0].date}T00:00:00Z`) : null;
              const accountCreatedAt =
                acc.created_at ? new Date(acc.created_at) : new Date();
              const effectiveStartDate = earliestTxDate || accountCreatedAt;

              // Pre-compute category metadata once and partition transactions by month bucket: O(T)
              const txsByMonth = new Map<string, Array<{ tx: Transaction; highLevelCat: string }>>();
              for (const tx of accountTxs) {
                const monthKey = tx.date.slice(0, 7);
                let list = txsByMonth.get(monthKey);
                if (!list) {
                  list = [];
                  txsByMonth.set(monthKey, list);
                }
                const highLevelCat = getCategoryMeta(tx.category || tx.category_detailed).highLevelCategory;
                list.push({ tx, highLevelCat });
              }

              const getCandidateTxs = (startIso: string, endIso: string) => {
                const startMonth = startIso.slice(0, 7);
                const endMonth = endIso.slice(0, 7);
                if (startMonth === endMonth) {
                  const list = txsByMonth.get(startMonth);
                  if (!list) return [];
                  return list.filter((item) => item.tx.date >= startIso && item.tx.date <= endIso);
                }
                const candidates: Array<{ tx: Transaction; highLevelCat: string }> = [];
                for (const [mKey, list] of txsByMonth.entries()) {
                  if (mKey >= startMonth && mKey <= endMonth) {
                    for (const item of list) {
                      if (item.tx.date >= startIso && item.tx.date <= endIso) {
                        candidates.push(item);
                      }
                    }
                  }
                }
                return candidates;
              };

              const cardSnapshots = snapshotsByAccount.get(acc.id) || [];
              const cardSnapshotsMap = new Map<string, AccountBenefitPeriodSnapshotRecord>(
                cardSnapshots.map((s) => [`${s.benefit_id}:${new Date(s.period_start).toISOString()}`, s])
              );

              const evaluatedBenefits: EvaluatedBenefit[] = [];
              const previousBenefits: EvaluatedBenefit[] = [];

              let cardRealized = 0;
              let cardLimit = 0;

              for (const rule of cardConfig.benefits) {
                const isOneTime = rule.period === BenefitPeriod.ONE_TIME;
                const state = stateMap.get(rule.id);

                if (state?.status === BenefitStatus.INELIGIBLE) {
                  continue;
                }

                if (isOneTime && !state) {
                  const eligibility = evaluateWelcomeOfferEligibility({
                    rule,
                    accountCreatedAt,
                    lastPaymentDate: acc.last_payment_date,
                    transactions: accountTxs,
                    now,
                  });
                  if (!eligibility.eligible) {
                    continue;
                  }
                }

                const spentRaw = state?.spent_amount ?? 0;
                const window = state
                  ? { periodStart: new Date(state.period_start), periodEnd: new Date(state.period_end) }
                  : calculatePeriodWindow(rule, effectiveStartDate, now);

                if (
                  state?.last_transaction_date_applied &&
                  (!latestSyncDate || state.last_transaction_date_applied > latestSyncDate)
                ) {
                  latestSyncDate = state.last_transaction_date_applied;
                }

                // Round to whole dollars (cap realized spend at limit so it never exceeds limit)
                const limitRounded = Math.round(rule.limit);
                const cappedSpentRaw = Math.min(rule.limit, Math.max(0, spentRaw));
                const spentAmountRounded = Math.min(limitRounded, Math.round(cappedSpentRaw));
                const remainingAmountRounded = Math.max(0, limitRounded - spentAmountRounded);
                const percentage = Math.min(100, Math.round((cappedSpentRaw / rule.limit) * 100));

                const isCompleted = state?.status === BenefitStatus.COMPLETED || spentRaw >= rule.limit;
                const isExpired =
                  state?.status === BenefitStatus.EXPIRED || now.getTime() > window.periodEnd.getTime();
                const status: BenefitStatus = isCompleted
                  ? BenefitStatus.COMPLETED
                  : isExpired
                  ? BenefitStatus.EXPIRED
                  : BenefitStatus.ACTIVE;

                const msRemaining = Math.max(0, window.periodEnd.getTime() - now.getTime());
                const daysRemaining = Math.ceil(msRemaining / (1000 * 60 * 60 * 24));

                let dailyPaceNeededRounded: number | undefined;
                if (
                  rule.type === BenefitType.SIGNUP_BONUS &&
                  status === BenefitStatus.ACTIVE &&
                  daysRemaining > 0
                ) {
                  dailyPaceNeededRounded = Math.ceil(remainingAmountRounded / daysRemaining);
                }

                let periodLabel: string | undefined;
                if (rule.period === BenefitPeriod.MONTHLY) {
                  periodLabel = `${monthNames[window.periodStart.getUTCMonth()]} ${window.periodStart.getUTCFullYear()}`;
                } else if (rule.period === BenefitPeriod.QUARTERLY) {
                  periodLabel = `Q${Math.floor(window.periodStart.getUTCMonth() / 3) + 1} ${window.periodStart.getUTCFullYear()}`;
                } else if (rule.period === BenefitPeriod.SEMIANNUALLY) {
                  const hNum = window.periodStart.getUTCMonth() < 6 ? 1 : 2;
                  periodLabel = `H${hNum} ${window.periodStart.getUTCFullYear()} (${hNum === 1 ? "Jan–Jun" : "Jul–Dec"})`;
                } else if (rule.period === BenefitPeriod.YEARLY) {
                  periodLabel = `${window.periodStart.getUTCFullYear()}`;
                } else if (rule.period === BenefitPeriod.ONE_TIME) {
                  periodLabel = "Welcome Offer";
                }

                // If a one_time signup bonus is expired or completed after its window ended,
                // read historical record without scanning transactions or saving snapshots on load.
                if (
                  isOneTime &&
                  (status === BenefitStatus.EXPIRED ||
                    (status === BenefitStatus.COMPLETED && isExpired))
                ) {
                  const pwStartIso = window.periodStart.toISOString();
                  const snapshotKey = `${rule.id}:${pwStartIso}`;
                  const existingSnapshot = cardSnapshotsMap.get(snapshotKey);

                  if (existingSnapshot) {
                    const prevSpent = Math.min(rule.limit, Math.max(0, existingSnapshot.spent_amount));
                    const prevSpentRounded = Math.min(limitRounded, Math.round(prevSpent));
                    const prevRemainingRounded = Math.max(0, limitRounded - prevSpentRounded);
                    const prevPercentage = Math.min(100, Math.round((prevSpent / rule.limit) * 100));

                    previousBenefits.push({
                      rule,
                      spentAmount: prevSpent,
                      spentAmountRounded: prevSpentRounded,
                      limitRounded,
                      remainingAmountRounded: prevRemainingRounded,
                      percentage: prevPercentage,
                      status: existingSnapshot.status as BenefitStatus,
                      periodStart: pwStartIso,
                      periodEnd: window.periodEnd.toISOString(),
                      periodLabel: "Welcome Offer",
                      daysRemaining: 0,
                      isOneTime: true,
                      lastTransactionDateApplied: existingSnapshot.last_transaction_date_applied,
                      matchingTransactionIds: existingSnapshot.matching_transaction_ids,
                      matchingTransactions: [],
                    });
                  } else if (state) {
                    previousBenefits.push({
                      rule,
                      spentAmount: cappedSpentRaw,
                      spentAmountRounded,
                      limitRounded,
                      remainingAmountRounded,
                      percentage,
                      status,
                      periodStart: pwStartIso,
                      periodEnd: window.periodEnd.toISOString(),
                      periodLabel: "Welcome Offer",
                      daysRemaining: 0,
                      isOneTime: true,
                      lastTransactionDateApplied: state.last_transaction_date_applied || null,
                      matchingTransactionIds: [],
                      matchingTransactions: [],
                    });
                  }
                  continue;
                }

                const activeWindowStartIso = window.periodStart.toISOString().split("T")[0];
                const activeWindowEndIso = window.periodEnd.toISOString().split("T")[0];

                const activeMatchingTxs: Array<{
                  id: string;
                  name: string;
                  merchantName?: string | null;
                  amount: number;
                  date: string;
                  category?: string | null;
                }> = [];

                const activeCandidates = getCandidateTxs(activeWindowStartIso, activeWindowEndIso);
                for (const { tx, highLevelCat } of activeCandidates) {
                  const matches = transactionMatchesCriteria(
                    {
                      name: tx.name,
                      merchantName: tx.merchant_name,
                      category: tx.category,
                      categoryDetailed: tx.category_detailed,
                      highLevelCategory: highLevelCat,
                    },
                    rule.criteria
                  );
                  if (matches) {
                    const isRebate =
                      rule.type === BenefitType.CREDIT &&
                      (rule.creditType === CreditType.REBATE || !rule.creditType);
                    if (isRebate && tx.amount >= 0) continue;
                    if (!isRebate && tx.amount <= 0) continue;
                    activeMatchingTxs.push({
                      id: tx.id,
                      name: tx.name,
                      merchantName: tx.merchant_name,
                      amount: tx.amount,
                      date: tx.date,
                      category: tx.category,
                    });
                  }
                }

                if (daysRemaining <= 30 && status === BenefitStatus.ACTIVE) {
                  expiringThisMonthCount++;
                }

                if (status === BenefitStatus.COMPLETED) {
                  completedPerksCount++;
                } else if (status === BenefitStatus.ACTIVE) {
                  activePerksCount++;
                }

                const realizedTowardLimit = Math.min(spentAmountRounded, limitRounded);
                cardRealized += realizedTowardLimit;
                cardLimit += limitRounded;

                evaluatedBenefits.push({
                  rule,
                  spentAmount: cappedSpentRaw,
                  spentAmountRounded,
                  limitRounded,
                  remainingAmountRounded,
                  percentage,
                  status,
                  periodStart: window.periodStart.toISOString(),
                  periodEnd: window.periodEnd.toISOString(),
                  periodLabel,
                  daysRemaining,
                  isOneTime,
                  dailyPaceNeededRounded,
                  lastTransactionDateApplied: state?.last_transaction_date_applied || null,
                  matchingTransactionIds: activeMatchingTxs.map((t) => t.id),
                  matchingTransactions: activeMatchingTxs,
                });

                if (isOneTime) {
                  continue;
                }

                // Calculate Previous / Historical Benefit Cycles for recurring rules
                const previousWindows = calculatePreviousPeriodWindows(rule, effectiveStartDate, now);
                for (const pw of previousWindows) {
                  const pwStartIso = pw.periodStart.toISOString();
                  const snapshotKey = `${rule.id}:${pwStartIso}`;
                  const existingSnapshot = cardSnapshotsMap.get(snapshotKey);

                  if (existingSnapshot) {
                    const prevSpent = Math.min(rule.limit, Math.max(0, existingSnapshot.spent_amount));
                    const prevLimitRounded = Math.round(rule.limit);
                    const prevSpentRounded = Math.min(prevLimitRounded, Math.round(prevSpent));
                    const prevRemainingRounded = Math.max(0, prevLimitRounded - prevSpentRounded);
                    const prevPercentage = Math.min(100, Math.round((prevSpent / rule.limit) * 100));

                    previousBenefits.push({
                      rule,
                      spentAmount: prevSpent,
                      spentAmountRounded: prevSpentRounded,
                      limitRounded: prevLimitRounded,
                      remainingAmountRounded: prevRemainingRounded,
                      percentage: prevPercentage,
                      status: existingSnapshot.status,
                      periodStart: pwStartIso,
                      periodEnd: pw.periodEnd.toISOString(),
                      periodLabel: pw.periodLabel,
                      daysRemaining: 0,
                      isOneTime: rule.period === BenefitPeriod.ONE_TIME,
                      lastTransactionDateApplied: existingSnapshot.last_transaction_date_applied,
                      matchingTransactionIds: existingSnapshot.matching_transaction_ids,
                      matchingTransactions: [],
                    });
                    continue;
                  }

                  const startIso = pw.periodStart.toISOString().split("T")[0];
                  const endIso = pw.periodEnd.toISOString().split("T")[0];
                  const candidates = getCandidateTxs(startIso, endIso);

                  let prevSpentRaw = 0;
                  let prevLastTxDate: string | null = null;
                  const prevMatchingTxs: Array<{
                    id: string;
                    name: string;
                    merchantName?: string | null;
                    amount: number;
                    date: string;
                    category?: string | null;
                  }> = [];

                  for (const { tx, highLevelCat } of candidates) {
                    const matches = transactionMatchesCriteria(
                      {
                        name: tx.name,
                        merchantName: tx.merchant_name,
                        category: tx.category,
                        categoryDetailed: tx.category_detailed,
                        highLevelCategory: highLevelCat,
                      },
                      rule.criteria
                    );
                    if (matches) {
                      const isRebate =
                        rule.type === BenefitType.CREDIT &&
                        (rule.creditType === CreditType.REBATE || !rule.creditType);
                      if (isRebate && tx.amount >= 0) continue;
                      if (!isRebate && tx.amount <= 0) continue;
                      const contribution = isRebate ? Math.abs(tx.amount) : tx.amount;
                      prevSpentRaw += contribution;
                      if (!prevLastTxDate || tx.date > prevLastTxDate) {
                        prevLastTxDate = tx.date;
                      }
                      prevMatchingTxs.push({
                        id: tx.id,
                        name: tx.name,
                        merchantName: tx.merchant_name,
                        amount: tx.amount,
                        date: tx.date,
                        category: tx.category,
                      });
                      if (prevSpentRaw >= rule.limit) {
                        break; // Short-circuit: once limit is met, stop checking further transactions
                      }
                    }
                  }

                  const prevSpent = Math.min(rule.limit, Math.max(0, prevSpentRaw));
                  const prevLimitRounded = Math.round(rule.limit);
                  const prevSpentRounded = Math.min(prevLimitRounded, Math.round(prevSpent));
                  const prevRemainingRounded = Math.max(0, prevLimitRounded - prevSpentRounded);
                  const prevPercentage = Math.min(100, Math.round((prevSpent / rule.limit) * 100));
                  const prevIsCompleted = prevSpentRaw >= rule.limit;
                  const prevStatus: BenefitStatus = prevIsCompleted
                    ? BenefitStatus.COMPLETED
                    : BenefitStatus.EXPIRED;

                  previousBenefits.push({
                    rule,
                    spentAmount: prevSpent,
                    spentAmountRounded: prevSpentRounded,
                    limitRounded: prevLimitRounded,
                    remainingAmountRounded: prevRemainingRounded,
                    percentage: prevPercentage,
                    status: prevStatus,
                    periodStart: pwStartIso,
                    periodEnd: pw.periodEnd.toISOString(),
                    periodLabel: pw.periodLabel,
                    daysRemaining: 0,
                    isOneTime: rule.period === BenefitPeriod.ONE_TIME,
                    lastTransactionDateApplied: prevLastTxDate,
                    matchingTransactionIds: prevMatchingTxs.map((t) => t.id),
                    matchingTransactions: prevMatchingTxs,
                  });

                  newSnapshotsToSave.push({
                    account_id: acc.id,
                    benefit_id: rule.id,
                    period_label: pw.periodLabel,
                    period_start: pw.periodStart,
                    period_end: pw.periodEnd,
                    spent_amount: prevSpentRaw,
                    status: prevStatus,
                    last_transaction_date_applied: prevLastTxDate,
                    matching_transaction_ids: prevMatchingTxs.map((t) => t.id),
                  });
                }
              }

              // Sort previous benefits: most recent periodEnd first, then alphabetical by name
              previousBenefits.sort((a, b) => {
                const timeDiff = new Date(b.periodEnd).getTime() - new Date(a.periodEnd).getTime();
                if (timeDiff !== 0) return timeDiff;
                return a.rule.name.localeCompare(b.rule.name);
              });

              for (const pb of previousBenefits) {
                grandTotalPreviousRealized += Math.min(pb.spentAmountRounded, pb.limitRounded);
                grandTotalPreviousTarget += pb.limitRounded;
                if (pb.status === BenefitStatus.COMPLETED) {
                  previousCompletedCount++;
                }
              }

              grandTotalRealized += cardRealized;
              grandTotalTarget += cardLimit;

              evaluatedCards.push({
                account: {
                  id: acc.id,
                  name: acc.name,
                  officialName: acc.official_name,
                  mask: acc.mask,
                  colorGradient: acc.color_gradient || cardConfig.cardGradient || null,
                },
                cardConfig,
                benefits: evaluatedBenefits,
                previousBenefits,
                totalRealizedRounded: cardRealized,
                totalLimitRounded: cardLimit,
              });
            },
            { "account.id": acc.id, "account.name": acc.name }
          );
        }

        const realizedPercentage =
          grandTotalTarget > 0 ? Math.min(100, Math.round((grandTotalRealized / grandTotalTarget) * 100)) : 0;

        const dashboardData: BenefitsDashboardData = {
          totalRealizedRounded: grandTotalRealized,
          totalTargetRounded: grandTotalTarget,
          realizedPercentage,
          activePerksCount,
          completedPerksCount,
          expiringThisMonthCount,
          cards: evaluatedCards,
          lastSyncedAt: latestSyncDate,
          totalPreviousRealizedRounded: grandTotalPreviousRealized,
          totalPreviousTargetRounded: grandTotalPreviousTarget,
          previousCompletedCount,
        };

        if (newSnapshotsToSave.length > 0) {
          await withSpan(
            "benefits.save_benefit_snapshots",
            async (saveSpan) => {
              try {
                await this.repository.saveBenefitPeriodSnapshots(newSnapshotsToSave);
              } catch (err) {
                console.error("Failed to persist historical benefit snapshots:", err);
                saveSpan.recordException(err as Error);
              }
            },
            { "snapshots.count": newSnapshotsToSave.length }
          );
        }

        screenCache.set(userId, "benefits", dashboardData, BENEFITS_CACHE_TTL_MS);
        return dashboardData;
      },
      { "user.id": userId }
    );
  }
}

export const benefitsService = new BenefitsService();

export const ensureMissingUserBenefitStates = (userId: string, now?: Date) =>
  benefitsService.ensureMissingUserBenefitStates(userId, now);

export const checkAndReloadUserBenefits = (userId: string, now?: Date) =>
  benefitsService.checkAndReloadUserBenefits(userId, now);

export const checkUserBenefitsNeedReload = (userId: string, now?: Date) =>
  benefitsService.checkUserBenefitsNeedReload(userId, now);

export const evaluateAllUserBenefits = (userId: string, now?: Date) =>
  benefitsService.evaluateAllUserBenefits(userId, now);

export const evaluateAndSaveUserBenefits = (userId: string, now?: Date) =>
  benefitsService.evaluateAllUserBenefits(userId, now);

export const getEvaluatedBenefitsDashboard = (userId: string, now?: Date) =>
  benefitsService.getEvaluatedBenefitsDashboard(userId, now);
