"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Sparkles,
  Star,
  Zap,
  CheckCircle2,
  Clock,
  RotateCw,
  Award,
  CreditCard,
  Plane,
  UtensilsCrossed,
  ShoppingBag,
  Tv,
  Car,
  Hotel,
  Coffee,
  Info,
  X,
  ShieldCheck,
  TrendingUp,
  Ticket,
  ArrowUpRight,
} from "lucide-react";
import {
  BenefitsDashboardData,
  EvaluatedCardBenefits,
  EvaluatedBenefit,
  BenefitTypeFilter,
  BenefitStatusFilter,
} from "@/lib/benefits/types";
import { BenefitPeriod, BenefitStatus, BenefitType } from "@/lib/benefits/constants";
import { filterCardBenefits, computeBenefitStatusCounts } from "@/lib/benefits/filters";
import { formatWholeDollar } from "@/lib/format";
import { getAccountDisplayName } from "@/lib/dashboard-helpers";
import { TabHeader } from "./TabHeader";
import { SlidingToggle } from "./SlidingToggle";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";

interface BenefitsViewProps {
  onBackToOverview?: () => void;
  isOffline?: boolean;
  refreshTrigger?: number | boolean;
  onFocusBenefitTransactions?: (params: {
    accountId?: string;
    transactionIds: string[];
    title: string;
    subtitle?: string;
  }) => void;
}

/** Helper icon selector based on benefit rule name/id */
function getBenefitIcon(id: string, name: string) {
  const lower = (id + " " + name).toLowerCase();
  if (
    lower.includes("dining") ||
    lower.includes("restaurant") ||
    lower.includes("food") ||
    lower.includes("resy") ||
    lower.includes("doordash")
  ) {
    return UtensilsCrossed;
  }
  if (lower.includes("dunkin") || lower.includes("coffee")) {
    return Coffee;
  }
  if (
    lower.includes("uber") ||
    lower.includes("lyft") ||
    lower.includes("waymo") ||
    lower.includes("ride") ||
    lower.includes("transit") ||
    lower.includes("taxi") ||
    lower.includes("rental") ||
    lower.includes("avis") ||
    lower.includes("budget")
  ) {
    return Car;
  }
  if (lower.includes("flight") || lower.includes("airline") || lower.includes("travel")) {
    return Plane;
  }
  if (lower.includes("hotel") || lower.includes("resort") || lower.includes("stay")) {
    return Hotel;
  }
  if (lower.includes("stubhub") || lower.includes("viagogo") || lower.includes("ticket") || lower.includes("concert")) {
    return Ticket;
  }
  if (lower.includes("entertainment") || lower.includes("streaming") || lower.includes("disney")) {
    return Tv;
  }
  if (
    lower.includes("saks") ||
    lower.includes("walmart") ||
    lower.includes("amazon") ||
    lower.includes("shopping") ||
    lower.includes("lululemon") ||
    lower.includes("instacart") ||
    lower.includes("equinox")
  ) {
    return ShoppingBag;
  }
  if (
    lower.includes("pqp") ||
    lower.includes("status") ||
    lower.includes("threshold") ||
    lower.includes("points") ||
    lower.includes("milestone") ||
    lower.includes("award")
  ) {
    return Award;
  }
  return Sparkles;
}

export function BenefitsView({
  onBackToOverview: _onBackToOverview,
  isOffline,
  refreshTrigger,
  onFocusBenefitTransactions,
}: BenefitsViewProps) {
  const [data, setData] = useState<BenefitsDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string>("all");
  const [benefitTypeFilter, setBenefitTypeFilter] = useState<BenefitTypeFilter>("all");
  const [benefitStatusFilter, setBenefitStatusFilter] = useState<BenefitStatusFilter>("all");
  const [inspectingBenefit, setInspectingBenefit] = useState<{
    benefit: EvaluatedBenefit;
    cardName: string;
    accountMask: string | null;
    accountId: string;
  } | null>(null);

  const fetchBenefits = useCallback(async (recalculate: boolean = false) => {
    try {
      if (recalculate) {
        setRefreshing(true);
        if (isDownloadedOnPhone()) {
          await pwaStorage.invalidateBenefits();
        }
      } else {
        setLoading(true);
      }

      const res = recalculate
        ? await fetch("/api/benefits", { method: "POST", cache: "no-store" })
        : await fetch("/api/benefits");
      const json = await res.json();
      if (res.ok) {
        const nextData = recalculate && json?.data ? json.data : json;
        setData(nextData);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveBenefits(nextData);
        }
      }
    } catch (err) {
      console.error("Failed to load benefits:", err);
      if (isDownloadedOnPhone()) {
        const cached = await pwaStorage.getBenefits();
        if (cached) {
          setData(cached);
        }
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchBenefits();
  }, [fetchBenefits, refreshTrigger]);

  useEffect(() => {
    const handleSyncComplete = () => {
      fetchBenefits();
    };
    window.addEventListener("app:sync-complete", handleSyncComplete);
    return () => window.removeEventListener("app:sync-complete", handleSyncComplete);
  }, [fetchBenefits]);

  const isPrevious = benefitTypeFilter === "previous";

  // Dynamic status counts for toggle badges
  const statusCounts = useMemo(() => {
    if (!data) return { all: 0, active: 0, completed: 0, expiring: 0 };
    return computeBenefitStatusCounts({
      cards: data.cards,
      selectedCardId,
      benefitTypeFilter,
    });
  }, [data, selectedCardId, benefitTypeFilter]);

  // Filter cards to only those that have benefits matching the active card, type, and status filters
  const cardsWithMatchingBenefits = useMemo(() => {
    if (!data) return [];
    return filterCardBenefits({
      cards: data.cards,
      selectedCardId,
      benefitTypeFilter,
      benefitStatusFilter,
    });
  }, [data, selectedCardId, benefitTypeFilter, benefitStatusFilter]);

  const hasActiveFilters =
    selectedCardId !== "all" || benefitTypeFilter !== "all" || benefitStatusFilter !== "all";

  const emptyMessage = useMemo(() => {
    const selectedCard =
      selectedCardId !== "all" ? data?.cards.find((c) => c.account.id === selectedCardId) : null;
    const cardName = selectedCard
      ? selectedCard.cardConfig.shortName || getAccountDisplayName(selectedCard.account) || selectedCard.cardConfig.name
      : "your cards";

    if (benefitStatusFilter === "completed") {
      return selectedCard
        ? `No maxed benefits found for ${cardName} yet.`
        : "No maxed benefits found across your cards yet.";
    }
    if (benefitStatusFilter === "expiring") {
      return selectedCard
        ? `No benefits expiring soon for ${cardName}.`
        : "No benefits expiring soon across your cards.";
    }
    if (benefitStatusFilter === "active") {
      return selectedCard
        ? `No active benefits currently in progress for ${cardName}.`
        : "No active benefits currently in progress across your cards.";
    }
    if (benefitTypeFilter === "previous") {
      return selectedCard
        ? `No previous benefit cycles recorded for ${cardName} yet.`
        : "No previous benefit cycles recorded yet across your cards.";
    }
    if (benefitTypeFilter === "signup_bonus") {
      return selectedCard
        ? `No active welcome bonus offers found for ${cardName}.`
        : "No active welcome bonus offers found across your cards.";
    }
    if (benefitTypeFilter === "spend_threshold") {
      return selectedCard
        ? `No spend threshold benefits found for ${cardName}.`
        : "No spend threshold benefits found across your cards.";
    }
    if (benefitTypeFilter === "credit") {
      return selectedCard
        ? `No statement credits found for ${cardName}.`
        : "No statement credits found across your cards.";
    }
    return selectedCard
      ? `No benefits found for ${cardName}.`
      : "No benefits match your current filter selection.";
  }, [benefitStatusFilter, benefitTypeFilter, selectedCardId, data]);

  // Extract all signup bonuses to spotlight at the top (respecting active card, type, and status filters)
  const allSignupBonuses = useMemo(() => {
    if (!data) return [];
    if (benefitTypeFilter !== "all" && benefitTypeFilter !== "signup_bonus") return [];

    const bonuses: { card: EvaluatedCardBenefits; benefit: EvaluatedBenefit }[] = [];
    for (const card of data.cards) {
      if (selectedCardId !== "all" && card.account.id !== selectedCardId) continue;
      for (const b of card.benefits) {
        if (
          b.rule.type === BenefitType.SIGNUP_BONUS &&
          b.status !== BenefitStatus.EXPIRED &&
          b.status !== BenefitStatus.INELIGIBLE
        ) {
          if (benefitStatusFilter === "completed" && b.status !== BenefitStatus.COMPLETED) continue;
          if (benefitStatusFilter === "active" && b.status !== BenefitStatus.ACTIVE) continue;
          if (
            benefitStatusFilter === "expiring" &&
            (b.status !== BenefitStatus.ACTIVE || b.daysRemaining > 30)
          ) {
            continue;
          }
          bonuses.push({ card, benefit: b });
        }
      }
    }
    return bonuses;
  }, [data, selectedCardId, benefitTypeFilter, benefitStatusFilter]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-12">
      {/* Top Header */}
      <TabHeader
        title="Card Benefits & Limits"
        icon={Star}
        description="Track periodic spending limits, annual purchase credits, and non-recurring welcome bonus goals."
        badge={
          data?.lastSyncedAt ? (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 border border-cyan-500/20 text-cyan-300">
              <RotateCw className="w-3 h-3 text-cyan-400" />
              <span>Cursor: {data.lastSyncedAt}</span>
            </span>
          ) : undefined
        }
        actions={
          <button
            onClick={() => fetchBenefits(true)}
            disabled={refreshing || isOffline}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl glass-card border border-white/10 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            title="Re-evaluate benefit rules against new transactions"
          >
            <RotateCw className={`w-3.5 h-3.5 text-cyan-400 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Evaluating..." : "Re-evaluate"}</span>
          </button>
        }
      />

      {loading ? (
        <div className="rounded-2xl glass-card p-12 text-center border border-white/5 space-y-4">
          <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-400">Loading credit card benefits & limits...</p>
        </div>
      ) : !data || data.cards.length === 0 ? (
        <div className="rounded-2xl glass-card p-8 sm:p-12 text-center border border-white/5 max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mx-auto text-cyan-400">
            <CreditCard className="w-6 h-6" />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white">No Linked Credit Cards Found</h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            Connect your Amex, Chase, or United credit card accounts in Plaid to automatically track dining credits, travel credits, and spend thresholds.
          </p>
        </div>
      ) : (
        <>
          {/* 1. Value Realized Hero Banner */}
          <div className="rounded-2xl glass-card border border-white/10 p-5 sm:p-6 bg-gradient-to-br from-[#1e233d] to-[#141728] shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
            <div className="flex items-start sm:items-center justify-between gap-3 sm:gap-4 mb-4">
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs font-semibold text-slate-400 tracking-wider uppercase">
                  Annual Realized Value ({new Date().getFullYear()})
                </span>
                <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2.5 mt-1">
                  <span className="text-2xl sm:text-3xl font-extrabold text-white shrink-0">
                    +{formatWholeDollar(data.totalRealizedRounded)}
                  </span>
                  <span className="text-xs sm:text-sm font-medium text-slate-400">
                    of {formatWholeDollar(data.totalTargetRounded)} available
                  </span>
                </div>
              </div>

              <div className="shrink-0 pt-0.5 sm:pt-0">
                <span
                  className="px-2.5 py-1 sm:px-3 rounded-full text-xs font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center gap-1 sm:gap-1.5"
                  title={`${data.realizedPercentage}% Unlocked`}
                >
                  <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {data.realizedPercentage}%<span className="hidden sm:inline"> Unlocked</span>
                  </span>
                </span>
              </div>
            </div>

            {/* Glowing Progress Track */}
            <div className="w-full bg-[#111424] h-2.5 rounded-full overflow-hidden border border-white/10 mb-4">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 transition-all duration-700 shadow-sm shadow-cyan-400/50"
                style={{ width: `${Math.min(100, Math.max(data.realizedPercentage > 0 ? 4 : 0, data.realizedPercentage))}%` }}
              />
            </div>

            {/* Bottom KPI Badges: Fits all 3 (perks, expiring, benefits) on mobile and desktop */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3 pt-2.5 border-t border-white/5 text-[11px] sm:text-xs">
              <button
                  type="button"
                  onClick={() =>
                      setBenefitStatusFilter((prev) => (prev === "active" ? "all" : "active"))
                  }
                  className={`flex items-center gap-1.5 sm:gap-2 min-w-0 p-1.5 rounded-xl transition-all cursor-pointer text-left ${
                      benefitStatusFilter === "active"
                          ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                          : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                  title="Filter to active benefits"
                  aria-pressed={benefitStatusFilter === "active"}
              >
                <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
                <span className="truncate">
                  <strong className="text-white">{statusCounts.active}</strong>{" "}
                  <span className="hidden sm:inline">ongoing benefits</span>
                  <span className="sm:hidden">benefits</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setBenefitStatusFilter((prev) => (prev === "completed" ? "all" : "completed"))
                }
                className={`flex items-center gap-1.5 sm:gap-2 min-w-0 p-1.5 rounded-xl transition-all cursor-pointer text-left ${
                  benefitStatusFilter === "completed"
                    ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                    : "text-slate-300 hover:text-white hover:bg-white/5"
                }`}
                title="Filter to maxed perks"
                aria-pressed={benefitStatusFilter === "completed"}
              >
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
                <span className="truncate">
                  <strong className="text-white">{statusCounts.completed}</strong>{" "}
                  <span className="hidden sm:inline">perks maxed</span>
                  <span className="sm:hidden">maxed</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setBenefitStatusFilter((prev) => (prev === "expiring" ? "all" : "expiring"))
                }
                className={`flex items-center gap-1.5 sm:gap-2 min-w-0 p-1.5 rounded-xl transition-all cursor-pointer text-left ${
                  benefitStatusFilter === "expiring"
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                    : "text-slate-300 hover:text-white hover:bg-white/5"
                }`}
                title="Filter to expiring benefits"
                aria-pressed={benefitStatusFilter === "expiring"}
              >
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
                <span className="truncate">
                  <strong className="text-amber-300">{statusCounts.expiring}</strong>{" "}
                  <span className="hidden sm:inline">expiring soon</span>
                  <span className="sm:hidden">expiring</span>
                </span>
              </button>
            </div>
          </div>

          {/* 2. Active Signup Bonus Spotlight Card (Non-recurring time-limited highlight) */}
          {allSignupBonuses.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <h2 className="text-sm font-bold text-white tracking-wide uppercase">
                    Active Welcome Bonuses
                  </h2>
                </div>
                <span className="text-[11px] font-semibold text-amber-400/90 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full">
                  ⚡ Non-recurring
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {allSignupBonuses.map(({ card, benefit }) => {
                  const hasMatchingTxs = Boolean(
                    benefit.matchingTransactionIds && benefit.matchingTransactionIds.length > 0
                  );

                  return (
                    <div
                      key={`${card.account.id}-${benefit.rule.id}`}
                        onClick={() => {
                          if (hasMatchingTxs && onFocusBenefitTransactions) {
                            onFocusBenefitTransactions({
                              accountId: card.account.id,
                              transactionIds: benefit.matchingTransactionIds!,
                              title: `${card.cardConfig.name} - ${benefit.rule.name}`,
                              subtitle: card.account.mask ? `•••• ${card.account.mask}` : undefined,
                            });
                          } else {
                            setInspectingBenefit({
                              benefit,
                              cardName: card.cardConfig.name,
                              accountMask: card.account.mask,
                              accountId: card.account.id,
                            });
                          }
                        }}
                        className="rounded-2xl glass-card border border-amber-500/30 p-4 sm:p-5 bg-gradient-to-br from-[#241f2f] via-[#1c1828] to-[#151322] shadow-lg relative overflow-hidden group hover:border-amber-400/50 transition-all cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div>
                            <div className="text-xs text-slate-400 flex items-center gap-1.5">
                              <span>{card.cardConfig.name}</span>
                              {card.account.mask && <span className="text-slate-500">• {card.account.mask}</span>}
                            </div>
                            <h3 className="text-base font-bold text-white mt-0.5 group-hover:text-amber-200 transition-colors">
                              {benefit.rule.rewardDescription || benefit.rule.name}
                            </h3>
                          </div>

                          {benefit.status === BenefitStatus.COMPLETED ? (
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Completed</span>
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              <span>{benefit.daysRemaining}d left</span>
                            </span>
                          )}
                        </div>

                        {/* Spend Progress */}
                        <div className="flex items-baseline justify-between text-xs my-2">
                          <span className="text-slate-300">
                            <strong className="text-white text-sm">
                              {formatWholeDollar(benefit.spentAmountRounded)}
                            </strong>{" "}
                            spent of {formatWholeDollar(benefit.limitRounded)} goal
                          </span>
                          <span className="font-bold text-cyan-300">
                            {formatWholeDollar(benefit.remainingAmountRounded)} to go
                          </span>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-[#0d0f1a] h-2.5 rounded-full overflow-hidden border border-white/10 mb-3">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 transition-all duration-500 shadow-sm shadow-amber-400/30"
                            style={{ width: `${Math.min(100, Math.max(benefit.percentage > 0 ? 3 : 0, benefit.percentage))}%` }}
                          />
                        </div>

                        {/* Footer with Daily Pace */}
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-white/5">
                          <span>
                            {benefit.dailyPaceNeededRounded ? (
                              <>
                                Needed:{" "}
                                <strong className="text-amber-300">
                                  ~{formatWholeDollar(benefit.dailyPaceNeededRounded)}/day
                                </strong>
                              </>
                            ) : (
                              <span className="text-emerald-400 font-semibold">Goal Completed! 🎉</span>
                            )}
                          </span>
                          <div className="flex items-center gap-2">
                            {hasMatchingTxs && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onFocusBenefitTransactions) {
                                    onFocusBenefitTransactions({
                                      accountId: card.account.id,
                                      transactionIds: benefit.matchingTransactionIds!,
                                      title: `${card.cardConfig.name} - ${benefit.rule.name}`,
                                      subtitle: card.account.mask ? `•••• ${card.account.mask}` : undefined,
                                    });
                                  }
                                }}
                                className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <span>{benefit.matchingTransactionIds!.length} qualifying txs</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectingBenefit({
                                  benefit,
                                  cardName: card.cardConfig.name,
                                  accountMask: card.account.mask,
                                  accountId: card.account.id,
                                });
                              }}
                              className="text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <span>Rules</span>
                              <Info className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                })}
              </div>
            </div>
          )}

          {/* 3. Filters Bar: Card Pills, Status Filter & Benefit Type Switcher */}
          <div className="space-y-2.5 pt-2">
            {/* Card selector pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <button
                onClick={() => setSelectedCardId("all")}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                  selectedCardId === "all"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                    : "text-slate-400 hover:text-white bg-white/5"
                }`}
              >
                All Cards ({data.cards.length})
              </button>
              {data.cards.map((c) => (
                <button
                  key={c.account.id}
                  onClick={() => setSelectedCardId(c.account.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    selectedCardId === c.account.id
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                      : "text-slate-400 hover:text-white bg-white/5"
                  }`}
                >
                  {c.cardConfig.shortName || getAccountDisplayName(c.account) || c.cardConfig.name}{" "}
                  {c.account.mask ? `(${c.account.mask})` : ""}
                </button>
              ))}
            </div>

            {/* Status toggle & Benefit type toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {/* Status filter toggle */}
              <div className="w-full sm:w-auto overflow-x-auto no-scrollbar max-w-full">
                <SlidingToggle
                  value={benefitStatusFilter}
                  onChange={(val) => setBenefitStatusFilter(val as any)}
                  options={[
                    { id: "all", label: "All" },
                    { id: "active", label: "Active", count: statusCounts.active },
                    { id: "completed", label: "Maxed", count: statusCounts.completed },
                    { id: "expiring", label: "Expiring", count: statusCounts.expiring },
                  ]}
                  fullWidth="mobile"
                  size="sm"
                  shape="rounded"
                  activeColor={
                    benefitStatusFilter === "completed"
                      ? "emerald"
                      : benefitStatusFilter === "expiring"
                      ? "amber"
                      : "cyan"
                  }
                  aria-label="Filter by benefit completion status"
                />
              </div>

              {/* Benefit type toggle */}
              <div className="w-full sm:w-auto overflow-x-auto no-scrollbar max-w-full">
                <SlidingToggle
                  value={benefitTypeFilter}
                  onChange={(val) => setBenefitTypeFilter(val as any)}
                  options={[
                    { id: "all", label: "All" },
                    { id: "credit", label: "Credits" },
                    { id: "spend_threshold", label: "Spend" },
                    { id: "signup_bonus", label: "Signups" },
                    { id: "previous", label: "Previous" },
                  ]}
                  fullWidth="mobile"
                  size="sm"
                  shape="rounded"
                  activeColor="cyan"
                  aria-label="Filter by benefit type"
                />
              </div>
            </div>
          </div>

          {/* 4. Cards & Benefits List */}
          <div className="space-y-6">
            {cardsWithMatchingBenefits.length === 0 ? (
              <div className="rounded-2xl glass-card border border-white/10 p-8 sm:p-12 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mx-auto text-cyan-400">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-bold text-white">No benefits found</h3>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                    {emptyMessage}
                  </p>
                </div>
                {hasActiveFilters && (
                  <button
                    onClick={() => {
                      setSelectedCardId("all");
                      setBenefitTypeFilter("all");
                      setBenefitStatusFilter("all");
                    }}
                    className="px-4 py-2 rounded-xl bg-cyan-500/20 text-cyan-300 text-xs font-semibold hover:bg-cyan-500/30 transition-all cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              cardsWithMatchingBenefits.map(({ card, benefits: cardBenefits }) => {
                const isFiltered =
                  isPrevious || benefitTypeFilter !== "all" || benefitStatusFilter !== "all";
                const totalCardRealized = isFiltered
                  ? cardBenefits.reduce(
                      (sum, b) => sum + Math.min(b.spentAmountRounded, b.limitRounded),
                      0
                    )
                  : card.totalRealizedRounded;
                const totalCardLimit = isFiltered
                  ? cardBenefits.reduce((sum, b) => sum + b.limitRounded, 0)
                  : card.totalLimitRounded;
                const maxedCount = cardBenefits.filter((b) => b.status === BenefitStatus.COMPLETED).length;

                return (
                  <div key={card.account.id} className="rounded-2xl glass-card border border-white/10 p-5 space-y-4">
                    {/* Card Header */}
                    <div className="flex items-center justify-between border-b border-white/5 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-3 h-8 rounded-full bg-gradient-to-b ${
                          card.cardConfig.cardGradient || "from-cyan-400 to-indigo-600"
                        }`}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-white">{card.cardConfig.name}</h3>
                          {card.account.mask && (
                            <span className="text-xs text-slate-400 font-mono bg-white/5 px-2 py-0.5 rounded-md">
                              {card.account.mask}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-400" title={getAccountDisplayName(card.account)}>
                          {getAccountDisplayName(card.account)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-slate-400">
                        {isPrevious ? "Past Realized" : "Card Realized"}
                      </div>
                      <div className="text-sm font-bold text-emerald-400">
                        +{formatWholeDollar(totalCardRealized)} / {formatWholeDollar(totalCardLimit)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {cardBenefits.length > 0 ? (
                          benefitStatusFilter === "expiring" ? (
                            `${cardBenefits.length} expiring soon`
                          ) : benefitStatusFilter === "completed" ? (
                            `${cardBenefits.length} maxed`
                          ) : benefitStatusFilter === "active" ? (
                            `${cardBenefits.length} active`
                          ) : (
                            `${maxedCount} / ${cardBenefits.length} maxed`
                          )
                        ) : (
                          <span className="invisible select-none" aria-hidden="true">
                            &nbsp;
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Benefits Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {cardBenefits.map((benefit) => {
                      const Icon = getBenefitIcon(benefit.rule.id, benefit.rule.name);
                      const isCompleted = benefit.status === BenefitStatus.COMPLETED;
                      const isExpired = benefit.status === BenefitStatus.EXPIRED;
                      const isPartiallyUsed = !isCompleted && benefit.spentAmountRounded > 0;

                      const hasMatchingTxs = Boolean(
                        benefit.matchingTransactionIds && benefit.matchingTransactionIds.length > 0
                      );

                      return (
                        <div
                          key={`${benefit.rule.id}-${benefit.periodStart}`}
                          onClick={() => {
                            if (hasMatchingTxs && onFocusBenefitTransactions) {
                              onFocusBenefitTransactions({
                                accountId: card.account.id,
                                transactionIds: benefit.matchingTransactionIds!,
                                title: `${card.cardConfig.name} - ${benefit.rule.name}`,
                                subtitle: card.account.mask ? `•••• ${card.account.mask}` : undefined,
                              });
                            } else {
                              setInspectingBenefit({
                                benefit,
                                cardName: card.cardConfig.name,
                                accountMask: card.account.mask,
                                accountId: card.account.id,
                              });
                            }
                          }}
                          className={`rounded-xl bg-[#15182b]/80 border p-3.5 flex flex-col justify-between transition-all group cursor-pointer ${
                            hasMatchingTxs
                              ? "border-white/5 hover:border-cyan-400/40 hover:bg-[#1a1e36]"
                              : "border-white/5 hover:border-white/15"
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    isCompleted
                                      ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                                      : isPartiallyUsed
                                      ? "bg-amber-500/15 text-amber-400 border border-amber-500/25"
                                      : isExpired 
                                      ? "bg-red-500/15 text-red-400 border border-red-400/30"
                                      : "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
                                  }`}
                                >
                                  <Icon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate">
                                    {benefit.rule.name}
                                  </h4>
                                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                                    {benefit.periodLabel && (
                                      <span className="font-semibold text-cyan-300/90">{benefit.periodLabel}</span>
                                    )}
                                    {benefit.periodLabel && <span>•</span>}
                                    <span className="capitalize">
                                      {benefit.rule.period === BenefitPeriod.ONE_TIME
                                        ? "Signup Offer"
                                        : `${benefit.rule.period} limit`}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Status Badge */}
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 flex items-center gap-1 ${
                                  isCompleted
                                    ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                    : isPartiallyUsed
                                    ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                    : isExpired
                                    ? "bg-red-500/15 text-red-400 border border-red-400/30"
                                    : "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                                }`}
                              >
                                {isCompleted ? (
                                  <>
                                    <span>100%</span>
                                  </>
                                ) : isPartiallyUsed ? (
                                  <>
                                    <span>{benefit.percentage}%</span>
                                  </>
                                ) : isExpired ? (
                                  <span>Unused</span>
                                ) : (
                                  `${benefit.percentage}%`
                                )}
                              </span>
                            </div>

                            {/* Progress & Numbers rounded to whole dollars */}
                            <div className="flex items-baseline justify-between text-xs my-2 font-mono">
                              <span className="text-slate-300">
                                <strong
                                  className={
                                    isCompleted
                                      ? "text-emerald-400"
                                      : isPartiallyUsed
                                      ? "text-amber-300"
                                      : "text-white"
                                  }
                                >
                                  {formatWholeDollar(benefit.spentAmountRounded)}
                                </strong>{" "}
                                / {formatWholeDollar(benefit.limitRounded)}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {isCompleted
                                  ? "Maxed"
                                  : isPartiallyUsed
                                  ? `${formatWholeDollar(benefit.remainingAmountRounded)} unused`
                                  : isExpired
                                  ? "Missed"
                                  : `${formatWholeDollar(benefit.remainingAmountRounded)} left`}
                              </span>
                            </div>

                            {/* Progress Bar */}
                            <div className="w-full bg-[#0c0e17] h-2 rounded-full overflow-hidden border border-white/10">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  isCompleted
                                    ? "bg-emerald-400 shadow-sm shadow-emerald-400/50"
                                    : isPartiallyUsed
                                    ? "bg-gradient-to-r from-amber-400 to-orange-400 shadow-sm shadow-amber-400/30"
                                    : isExpired
                                    ? "bg-slate-700/60"
                                    : "bg-gradient-to-r from-cyan-400 to-indigo-500 shadow-sm shadow-cyan-400/30"
                                }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(benefit.percentage > 0 ? 3 : 0, benefit.percentage)
                                )}%`,
                              }}
                            />
                          </div>
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mt-3 pt-2 border-t border-white/5">
                          <span className="truncate max-w-[130px] sm:max-w-[160px] text-[10px]">
                            {isPrevious || isExpired
                              ? `Ended ${new Date(benefit.periodEnd).toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                  timeZone: "UTC",
                                })}`
                              : benefit.rule.period === BenefitPeriod.ONE_TIME
                              ? `${benefit.daysRemaining}d remaining`
                              : `Resets in ${benefit.daysRemaining}d`}
                          </span>

                          <div className="flex items-center gap-2">
                            {hasMatchingTxs && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onFocusBenefitTransactions) {
                                    onFocusBenefitTransactions({
                                      accountId: card.account.id,
                                      transactionIds: benefit.matchingTransactionIds!,
                                      title: `${card.cardConfig.name} - ${benefit.rule.name}`,
                                      subtitle: card.account.mask ? `•••• ${card.account.mask}` : undefined,
                                    });
                                  }
                                }}
                                className="px-2 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-300 text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                                title="View qualifying transactions in ledger"
                              >
                                <span>
                                  {benefit.matchingTransactionIds!.length}{" "}
                                  {benefit.matchingTransactionIds!.length === 1 ? "tx" : "txs"}
                                </span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectingBenefit({
                                  benefit,
                                  cardName: card.cardConfig.name,
                                  accountMask: card.account.mask,
                                  accountId: card.account.id,
                                });
                              }}
                              className="text-slate-400 hover:text-cyan-300 text-[10px] font-semibold flex items-center gap-1 active:scale-95 transition-all p-0.5 cursor-pointer"
                            >
                              <span>Criteria</span>
                              <Info className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
        </>
      )}

      {/* 5. Rule & Criteria Inspector Modal */}
      {inspectingBenefit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl glass-card border border-white/10 bg-[#161a2e] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <span className="text-xs text-cyan-400 font-semibold uppercase tracking-wider">
                  Benefit Policy & Criteria
                </span>
                <h3 className="text-lg font-bold text-white mt-0.5">{inspectingBenefit.benefit.rule.name}</h3>
                <p className="text-xs text-slate-400">
                  {inspectingBenefit.cardName} {inspectingBenefit.accountMask ? `(••• ${inspectingBenefit.accountMask})` : ""}
                </p>
              </div>
              <button
                onClick={() => setInspectingBenefit(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Description */}
            {inspectingBenefit.benefit.rule.description && (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-[#101322] p-3 rounded-xl border border-white/5">
                {inspectingBenefit.benefit.rule.description}
              </p>
            )}

            {/* Details */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#121526] p-2.5 rounded-xl border border-white/5">
                <span className="text-slate-400 block mb-0.5">Reset Period</span>
                <span className="font-semibold text-white capitalize">{inspectingBenefit.benefit.rule.period}</span>
              </div>
              <div className="bg-[#121526] p-2.5 rounded-xl border border-white/5">
                <span className="text-slate-400 block mb-0.5">Limit Target</span>
                <span className="font-semibold text-white">
                  {formatWholeDollar(inspectingBenefit.benefit.limitRounded)}
                </span>
              </div>
              <div className="bg-[#121526] p-2.5 rounded-xl border border-white/5">
                <span className="text-slate-400 block mb-0.5">Current Progress</span>
                <span className="font-semibold text-cyan-300">
                  {formatWholeDollar(inspectingBenefit.benefit.spentAmountRounded)} ({inspectingBenefit.benefit.percentage}%)
                </span>
              </div>
              <div className="bg-[#121526] p-2.5 rounded-xl border border-white/5">
                <span className="text-slate-400 block mb-0.5">Time Remaining</span>
                <span className="font-semibold text-amber-300">
                  {inspectingBenefit.benefit.daysRemaining} days left
                </span>
              </div>
            </div>

            {/* Matcher Criteria */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-400">Plaid Transaction Matching Criteria</span>
              <div className="space-y-1.5 text-xs">
                {inspectingBenefit.benefit.rule.criteria.merchants && (
                  <div className="bg-[#101322] p-2.5 rounded-xl border border-white/5">
                    <span className="text-slate-400 block text-[11px] mb-1">Qualifying Merchants:</span>
                    <div className="flex flex-wrap gap-1">
                      {inspectingBenefit.benefit.rule.criteria.merchants.map((m) => (
                        <span key={m} className="px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-300 text-[11px]">
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {inspectingBenefit.benefit.rule.criteria.highLevelCategories && (
                  <div className="bg-[#101322] p-2.5 rounded-xl border border-white/5">
                    <span className="text-slate-400 block text-[11px] mb-1">High-Level Categories:</span>
                    <div className="flex flex-wrap gap-1">
                      {inspectingBenefit.benefit.rule.criteria.highLevelCategories.map((c) => (
                        <span key={c} className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 text-[11px]">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-[#101322] p-2.5 rounded-xl border border-white/5 flex items-center gap-2 text-slate-400 text-[11px]">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Automatically excludes credit card payments, transfers, and cash advances.</span>
                </div>
              </div>
            </div>

            {/* Qualifying Transactions in Cycle */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">
                  Qualifying Transactions in Period (
                  {inspectingBenefit.benefit.matchingTransactions?.length || 0})
                </span>
                {inspectingBenefit.benefit.matchingTransactionIds &&
                  inspectingBenefit.benefit.matchingTransactionIds.length > 0 &&
                  onFocusBenefitTransactions && (
                    <button
                      type="button"
                      onClick={() => {
                        const ids = inspectingBenefit.benefit.matchingTransactionIds!;
                        const accId = inspectingBenefit.accountId;
                        const cardTitle = `${inspectingBenefit.cardName} - ${inspectingBenefit.benefit.rule.name}`;
                        const sub = inspectingBenefit.accountMask
                          ? `•••• ${inspectingBenefit.accountMask}`
                          : undefined;
                        setInspectingBenefit(null);
                        onFocusBenefitTransactions({
                          accountId: accId,
                          transactionIds: ids,
                          title: cardTitle,
                          subtitle: sub,
                        });
                      }}
                      className="text-cyan-400 hover:text-cyan-300 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <span>View in Transactions Ledger</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
              </div>

              {inspectingBenefit.benefit.matchingTransactions &&
              inspectingBenefit.benefit.matchingTransactions.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {inspectingBenefit.benefit.matchingTransactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="bg-[#101322] p-2.5 rounded-xl border border-white/5 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0 flex-1 mr-2">
                        <span className="font-medium text-white truncate block">
                          {tx.name}
                        </span>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400">
                          <span>{tx.date}</span>
                          {tx.category && (
                            <>
                              <span>•</span>
                              <span>{tx.category}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="font-bold font-mono text-emerald-400 shrink-0">
                        ${tx.amount.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-[#101322] p-3 rounded-xl border border-white/5 text-center text-xs text-slate-500">
                  No qualifying transactions recorded for this period yet.
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                onClick={() => setInspectingBenefit(null)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-900 font-bold text-xs hover:opacity-95 active:scale-95 transition-all"
              >
                Close Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
