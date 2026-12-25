"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";
import {
  BarChart3,
  ChevronDown,
  SlidersHorizontal,
  TrendingUp,
  TrendingDown,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Circle,
  X,
  Wallet,
  Layers,
  Home,
  Utensils,
  ShoppingBag,
  Car,
  Tv,
  Activity,
  DollarSign,
  Plane,
  PiggyBank,
  Landmark,
  RefreshCw,
  RotateCcw,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";
import { CashflowBreakdownData } from "@/lib/db/types";
import { buildBreakdownCacheKey, extractPeriodBreakdowns } from "@/lib/breakdown-helpers";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";
import { formatCurrency } from "@/lib/format";
import { getAccountDisplayName } from "@/lib/dashboard-helpers";
import { TabHeader } from "./TabHeader";
import { SlidingToggle } from "./SlidingToggle";

function getDateRangeForPeriod(
  periodStr: string,
  timeframe: "monthly" | "yearly"
): { startDate?: string; endDate?: string } {
  if (timeframe === "monthly" && periodStr && periodStr.includes("-")) {
    const [y, m] = periodStr.split("-").map(Number);
    if (y && m) {
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const mStr = String(m).padStart(2, "0");
      return {
        startDate: `${y}-${mStr}-01`,
        endDate: `${y}-${mStr}-${String(lastDay).padStart(2, "0")}`,
      };
    }
  } else if (timeframe === "yearly" && periodStr) {
    const y = parseInt(periodStr, 10);
    if (y) {
      return {
        startDate: `${y}-01-01`,
        endDate: `${y}-12-31`,
      };
    }
  }
  return {};
}

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  food: Utensils,
  housing: Home,
  transport: Car,
  shopping: ShoppingBag,
  entertainment: Tv,
  health: Activity,
  income: DollarSign,
  travel: Plane,
  investment: TrendingUp,
  savings: PiggyBank,
  loan: Landmark,
  general: Layers,
};

interface CashflowBreakdownProps {
  userId?: string;
  initialAccountId?: string;
  onBackToOverview?: () => void;
  isOffline?: boolean;
  onNavigateToTransactions?: (params: {
    category?: string;
    type?: "all" | "expense" | "income";
    startDate?: string;
    endDate?: string;
    accountId?: string;
    title: string;
    subtitle?: string;
  }) => void;
}

export function CashflowBreakdown({
  userId = "",
  initialAccountId = "all",
  onBackToOverview: _onBackToOverview,
  isOffline = false,
  onNavigateToTransactions,
}: CashflowBreakdownProps) {
  // Horizon & Filter state
  const [timeframe, setTimeframe] = useState<"monthly" | "yearly">("monthly");
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(
    initialAccountId && initialAccountId !== "all" ? [initialAccountId] : []
  );
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);

  useEffect(() => {
    if (initialAccountId && initialAccountId !== "all") {
      setSelectedAccountIds([initialAccountId]);
    }
  }, [initialAccountId]);

  // Inflow vs Outflow toggle for Category breakdown
  const [categoryTab, setCategoryTab] = useState<"outflow" | "inflow">("outflow");

  // Filter Modal state
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);

  // Per-period React state cache (stores all 12 months & yearly comparison windows)
  const [periodCache, setPeriodCache] = useState<Record<string, CashflowBreakdownData>>({});
  const periodCacheRef = useRef<Record<string, CashflowBreakdownData>>({});
  const hydratedTimeframesRef = useRef<Set<string>>(new Set());
  const abortControllerRef = useRef<AbortController | null>(null);
  const prevUserIdRef = useRef<string>(userId);
  const [syncVersion, setSyncVersion] = useState(0);

  // Data & loading state
  const [fallbackData, setFallbackData] = useState<CashflowBreakdownData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isFullResponse = selectedAccountIds.length === 0 && selectedCategories.length === 0;
  const activePeriod = timeframe === "monthly" ? selectedMonth : selectedYear;
  const activeCacheKey = activePeriod
    ? buildBreakdownCacheKey(timeframe, activePeriod, selectedAccountIds, selectedCategories)
    : "";
  const cachedActiveData = activeCacheKey ? periodCache[activeCacheKey] : undefined;
  const data = cachedActiveData ?? fallbackData;

  const mergeIntoPeriodCache = useCallback(
    (
      tf: "monthly" | "yearly",
      periodMap: Record<string, CashflowBreakdownData>,
      accIds: string[],
      cats: string[]
    ) => {
      const updates: Record<string, CashflowBreakdownData> = {};
      for (const [period, entry] of Object.entries(periodMap)) {
        const key = buildBreakdownCacheKey(tf, period, accIds, cats);
        updates[key] = entry;
      }
      if (Object.keys(updates).length === 0) return;

      periodCacheRef.current = { ...periodCacheRef.current, ...updates };
      setPeriodCache((prev) => ({ ...prev, ...updates }));
    },
    []
  );

  // Reset React state cache if the authenticated user changes
  useEffect(() => {
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId;
      abortControllerRef.current?.abort();
      periodCacheRef.current = {};
      hydratedTimeframesRef.current.clear();
      setPeriodCache({});
      setFallbackData(null);
      setSelectedMonth("");
      setSelectedYear("");
      setError(null);
    }
  }, [userId]);

  // Clear React state cache and refetch when a Plaid sync / demo seed completes
  useEffect(() => {
    const handleSyncComplete = () => {
      abortControllerRef.current?.abort();
      periodCacheRef.current = {};
      hydratedTimeframesRef.current.clear();
      setPeriodCache({});
      setSyncVersion((v) => v + 1);
    };
    window.addEventListener("app:sync-complete", handleSyncComplete);
    return () => window.removeEventListener("app:sync-complete", handleSyncComplete);
  }, []);

  // Preserve carousel scroll position across selections to prevent jump
  const carouselRef = useRef<HTMLDivElement>(null);
  const scrollLeftRef = useRef<number>(0);

  useLayoutEffect(() => {
    if (carouselRef.current && scrollLeftRef.current > 0) {
      carouselRef.current.scrollLeft = scrollLeftRef.current;
    }
  });

  const handleCarouselScroll = () => {
    if (carouselRef.current) {
      scrollLeftRef.current = carouselRef.current.scrollLeft;
    }
  };

  // Hydrate cached months from PWA storage (IndexedDB) once per timeframe when installed on phone
  useEffect(() => {
    if (!isDownloadedOnPhone() || !isFullResponse) return;
    if (hydratedTimeframesRef.current.has(timeframe)) return;
    hydratedTimeframesRef.current.add(timeframe);
    let cancelled = false;

    (async () => {
      const cachedMap = await pwaStorage.getBreakdowns(timeframe);
      if (cancelled) return;
      const periods = Object.keys(cachedMap).sort().reverse();
      if (periods.length === 0) return;

      mergeIntoPeriodCache(timeframe, cachedMap, [], []);

      // Show the latest cached period immediately while the network refreshes
      setFallbackData((prev) => prev ?? cachedMap[periods[0]]);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [timeframe, isFullResponse, mergeIntoPeriodCache]);

  // Fetch breakdown from backend (serves instantly from React state cache when present)
  const fetchBreakdown = useCallback(
    async (options: { forceRefresh?: boolean } = {}) => {
      const cacheKey = activePeriod
        ? buildBreakdownCacheKey(timeframe, activePeriod, selectedAccountIds, selectedCategories)
        : "";

      if (!options.forceRefresh && cacheKey && periodCacheRef.current[cacheKey]) {
        setFallbackData(periodCacheRef.current[cacheKey]);
        setError(null);
        setLoading(false);
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams();
        params.set("timeframe", timeframe);
        if (timeframe === "monthly" && selectedMonth) params.set("month", selectedMonth);
        if (timeframe === "yearly" && selectedYear) params.set("year", selectedYear);
        for (const aId of selectedAccountIds) {
          params.append("accountId", aId);
        }
        for (const cat of selectedCategories) {
          params.append("category", cat);
        }

        const res = await fetch(`/api/breakdown?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error("Failed to load cashflow breakdown");
        }

        const breakdownData: CashflowBreakdownData = await res.json();
        if (controller.signal.aborted) return;

        const periodMap = extractPeriodBreakdowns(breakdownData);
        mergeIntoPeriodCache(timeframe, periodMap, selectedAccountIds, selectedCategories);

        const resolvedPeriod =
          (timeframe === "monthly" ? selectedMonth : selectedYear) || breakdownData.selectedPeriod;
        const resolvedData = periodMap[resolvedPeriod] || breakdownData;
        setFallbackData(resolvedData);

        // Update selected period if unset (next effect run hits periodCacheRef immediately — no double fetch)
        if (timeframe === "monthly" && !selectedMonth && breakdownData.selectedPeriod) {
          setSelectedMonth(breakdownData.selectedPeriod);
        } else if (timeframe === "yearly" && !selectedYear && breakdownData.selectedPeriod) {
          setSelectedYear(breakdownData.selectedPeriod);
        }

        // Persist all precomputed periods (e.g. last 12 months) to IndexedDB in the background
        if (isDownloadedOnPhone() && isFullResponse && Object.keys(periodMap).length > 0) {
          pwaStorage.saveBreakdowns(timeframe, periodMap).catch((err) => {
            console.warn("Failed to persist breakdowns to PWA storage:", err);
          });
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        console.warn("Failed to fetch breakdown, checking cache:", err);
        if (isDownloadedOnPhone()) {
          if (activePeriod) {
            const cached = await pwaStorage.getBreakdown(timeframe, activePeriod);
            if (cached) {
              mergeIntoPeriodCache(timeframe, { [activePeriod]: cached }, [], []);
              setFallbackData(cached);
              setError(null);
              setLoading(false);
              return;
            }
          } else {
            const cachedMap = await pwaStorage.getBreakdowns(timeframe);
            const periods = Object.keys(cachedMap).sort().reverse();
            if (periods.length > 0) {
              mergeIntoPeriodCache(timeframe, cachedMap, [], []);
              setFallbackData(cachedMap[periods[0]]);
              setError(null);
              setLoading(false);
              return;
            }
          }
        }
        setError(err.message || "Failed to load data");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [
      timeframe,
      selectedMonth,
      selectedYear,
      activePeriod,
      selectedAccountIds,
      selectedCategories,
      isFullResponse,
      mergeIntoPeriodCache,
    ]
  );

  useEffect(() => {
    fetchBreakdown({ forceRefresh: syncVersion > 0 && !activeCacheKey });
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchBreakdown, syncVersion, activeCacheKey]);

  // Switch Timeframe
  const handleTimeframeChange = (newTf: "monthly" | "yearly") => {
    if (newTf === timeframe) return;
    setTimeframe(newTf);
    scrollLeftRef.current = 0;
    if (carouselRef.current) {
      carouselRef.current.scrollLeft = 0;
    }
  };

  // Filter labels
  const accountFilterLabel = useMemo(() => {
    if (!data || selectedAccountIds.length === 0) return "All Accounts";
    if (selectedAccountIds.length === 1) {
      const acc = data.accounts.find((a) => a.id === selectedAccountIds[0]);
      return acc
        ? `${getAccountDisplayName(acc)}${acc.mask ? ` (*${acc.mask})` : ""}`
        : "1 Account";
    }
    return `${selectedAccountIds.length} Accounts`;
  }, [data, selectedAccountIds]);

  const categoryFilterLabel = useMemo(() => {
    if (selectedCategories.length === 0) return "All Categories";
    if (selectedCategories.length === 1) {
      return selectedCategories[0].replace(/_/g, " ");
    }
    return `${selectedCategories.length} Categories`;
  }, [selectedCategories]);

  // Icon mapping for categories (using backend icon identifiers)
  const getCategoryIcon = (iconKey?: string | null): LucideIcon => {
    if (!iconKey) return Layers;
    return CATEGORY_ICONS[iconKey.toLowerCase().trim()] || Layers;
  };

  const getCategoryColor = (index: number) => {
    const colors = [
      { text: "text-pink-400", bg: "bg-pink-500/20", bar: "bg-pink-500" },
      { text: "text-amber-400", bg: "bg-amber-500/20", bar: "bg-amber-500" },
      { text: "text-cyan-400", bg: "bg-cyan-500/20", bar: "bg-cyan-500" },
      { text: "text-emerald-400", bg: "bg-emerald-500/20", bar: "bg-emerald-500" },
      { text: "text-indigo-400", bg: "bg-indigo-500/20", bar: "bg-indigo-500" },
      { text: "text-violet-400", bg: "bg-violet-500/20", bar: "bg-violet-500" },
    ];
    return colors[index % colors.length];
  };

  // Comparison items in descending order (most recent on the left)
  const comparisonMonths = useMemo(() => {
    if (!data?.comparisonMonths || data.comparisonMonths.length === 0) return [];
    // Ensure descending order (most recent first) even if cached data was stored ascending
    if (
      data.comparisonMonths.length > 1 &&
      data.comparisonMonths[0].month < data.comparisonMonths[data.comparisonMonths.length - 1].month
    ) {
      return [...data.comparisonMonths].reverse();
    }
    return data.comparisonMonths;
  }, [data]);

  // Find max value in comparison months to scale bars
  const maxComparisonVal = useMemo(() => {
    if (!comparisonMonths || comparisonMonths.length === 0) return 1;
    let max = 1;
    for (const m of comparisonMonths) {
      if (m.inflow > max) max = m.inflow;
      if (m.outflow > max) max = m.outflow;
    }
    return max;
  }, [comparisonMonths]);

  return (
    <div className="space-y-6 pb-20 sm:pb-8">
      {/* 1. Header Navigation & Filter Button */}
      <TabHeader
        title="Cashflow Breakdown"
        icon={BarChart3}
        description="Analyze cash inflow, outflow, and net trends across accounts and categories."
        badge={
          isOffline ? (
            <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
              Offline
            </span>
          ) : undefined
        }
        actions={
          <button
            onClick={() => setIsFilterModalOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
              selectedAccountIds.length > 0 || selectedCategories.length > 0
                ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300"
                : "glass-card border-white/10 text-slate-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
            <span>Filters</span>
            {(selectedAccountIds.length > 0 || selectedCategories.length > 0) && (
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            )}
          </button>
        }
      />

      {/* 2. Timeframe Switcher (Segmented Control) */}
      <SlidingToggle
        value={timeframe}
        onChange={handleTimeframeChange}
        options={[
          { id: "monthly", label: "Monthly" },
          { id: "yearly", label: "Yearly" },
        ]}
        fullWidth
        size="lg"
        shape="pill"
        activeColor="cyan"
        aria-label="Timeframe horizon"
      />

      {/* 3. Filter Chips Bar */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-1">
        {/* Account Filter Chip */}
        <button
          onClick={() => setIsFilterModalOpen(true)}
          className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex-shrink min-w-0 ${
            selectedAccountIds.length > 0
              ? "bg-cyan-500/15 border-cyan-400/50 text-cyan-300"
              : "bg-[#262b48]/70 border-white/10 text-slate-300 hover:bg-white/10"
          }`}
        >
          <Wallet className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
          <span
            className={`truncate ${
              selectedAccountIds.length > 0
                ? "max-w-[85px] min-[390px]:max-w-[105px] sm:max-w-[160px]"
                : "max-w-[110px] sm:max-w-[160px]"
            }`}
            title={accountFilterLabel}
          >
            {accountFilterLabel}
          </span>
          {selectedAccountIds.length > 0 ? (
            <span
              onClick={(e) => {
                e.stopPropagation();
                setSelectedAccountIds([]);
              }}
              className="p-0.5 rounded-full hover:bg-white/20 text-slate-300 flex-shrink-0"
              title="Clear account filter"
            >
              <X className="w-3 h-3" />
            </span>
          ) : (
            <ChevronDown className="w-3 h-3 text-slate-400 flex-shrink-0" />
          )}
        </button>

        {/* Category Filter Chip */}
        <button
          onClick={() => setIsFilterModalOpen(true)}
          className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex-shrink min-w-0 ${
            selectedCategories.length > 0
              ? "bg-amber-500/15 border-amber-400/50 text-amber-300"
              : "bg-[#262b48]/70 border-white/10 text-slate-300 hover:bg-white/10"
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
          <span
            className={`truncate ${
              selectedCategories.length > 0
                ? "max-w-[85px] min-[390px]:max-w-[105px] sm:max-w-[140px]"
                : "max-w-[105px] sm:max-w-[140px]"
            }`}
            title={categoryFilterLabel}
          >
            {categoryFilterLabel}
          </span>
          {selectedCategories.length > 0 ? (
            <span
              onClick={(e) => {
                e.stopPropagation();
                setSelectedCategories([]);
              }}
              className="p-0.5 rounded-full hover:bg-white/20 text-slate-300 flex-shrink-0"
              title="Clear category filter"
            >
              <X className="w-3 h-3" />
            </span>
          ) : (
            <ChevronDown className="w-3 h-3 text-slate-400 flex-shrink-0" />
          )}
        </button>

        {(selectedAccountIds.length > 0 || selectedCategories.length > 0) && (
          <button
            onClick={() => {
              setSelectedAccountIds([]);
              setSelectedCategories([]);
            }}
            className="flex-shrink-0 p-1 sm:p-0 text-slate-400 hover:text-cyan-300 sm:underline ml-0.5 sm:ml-1 flex items-center gap-1 transition-colors"
            title="Reset filters"
            aria-label="Reset filters"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:hidden" />
            <span className="hidden sm:inline text-[11px]">Reset filters</span>
          </button>
        )}
      </div>

      {loading && !data ? (
        <div className="space-y-4 animate-pulse pt-2">
          <div className="h-44 rounded-3xl bg-white/5 border border-white/10" />
          <div className="h-32 rounded-3xl bg-white/5 border border-white/10" />
          <div className="h-56 rounded-3xl bg-white/5 border border-white/10" />
        </div>
      ) : error ? (
        <div className="p-8 text-center glass-card rounded-3xl border border-red-500/20 text-red-400">
          <p className="text-sm mb-3">{error}</p>
          <button
            onClick={() => fetchBreakdown({ forceRefresh: true })}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/20 transition-all inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      ) : data ? (
        <div className={`space-y-6 transition-opacity duration-150 ${loading && !cachedActiveData ? "opacity-60" : "opacity-100"}`}>
          {/* 4. Cashflow Summary Card */}
          <div className="relative overflow-hidden rounded-3xl glass-card p-5 sm:p-6 border border-white/10 shadow-xl">
            {/* Background subtle glow */}
            <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-400">
                {data.isCategoryFiltered && (data.isAccountFiltered || selectedAccountIds.length > 0)
                  ? `${data.filteredCategoryName} • ${data.filteredAccountName || accountFilterLabel} (${data.periodLabel})`
                  : data.isCategoryFiltered
                  ? `${data.filteredCategoryName} Spend (${data.periodLabel})`
                  : (data.isAccountFiltered || selectedAccountIds.length > 0)
                  ? `${data.filteredAccountName || accountFilterLabel} Cashflow (${data.periodLabel})`
                  : `Net Cashflow (${data.periodLabel})`}
              </span>

              {data.isCategoryFiltered ? (
                data.categoryShareOfTotal !== undefined && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    <span>
                      {data.categoryShareOfTotal}%
                      <span className="hidden sm:inline"> of total spend</span>
                    </span>
                  </span>
                )
              ) : (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                    data.net > 0
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : data.net < 0
                      ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                      : "bg-slate-500/20 text-slate-300 border border-slate-500/30"
                  }`}
                >
                  {data.net > 0 ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : data.net < 0 ? (
                    <TrendingDown className="w-3 h-3" />
                  ) : null}
                  <span>
                    {data.net > 0
                      ? `+${data.savingsRate}%`
                      : data.net < 0
                      ? `${Math.abs(data.savingsRate)}%`
                      : `0%`}
                  </span>
                </span>
              )}
            </div>

            {/* Primary Amount */}
            <div className="mb-4">
              <div
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  data.isCategoryFiltered
                    ? data.outflow > 0 && data.inflow === 0
                      ? "text-amber-400"
                      : data.inflow > 0 && data.outflow === 0
                      ? "text-emerald-400"
                      : data.net >= 0
                      ? "text-white"
                      : "text-rose-400"
                    : (data.isAccountFiltered || selectedAccountIds.length > 0)
                    ? data.outflow > 0 && data.inflow === 0
                      ? "text-rose-400"
                      : data.inflow > 0 && data.outflow === 0
                      ? "text-emerald-400"
                      : data.net >= 0
                      ? "text-white"
                      : "text-rose-400"
                    : data.net >= 0
                    ? "text-white"
                    : "text-rose-400"
                }`}
              >
                {data.isCategoryFiltered
                  ? data.outflow > 0 && data.inflow === 0
                    ? `-${formatCurrency(data.outflow)}`
                    : data.inflow > 0 && data.outflow === 0
                    ? `+${formatCurrency(data.inflow)}`
                    : `${data.net > 0 ? "+" : ""}${formatCurrency(data.net)}`
                  : (data.isAccountFiltered || selectedAccountIds.length > 0)
                  ? data.outflow > 0 && data.inflow === 0
                    ? `-${formatCurrency(data.outflow)}`
                    : data.inflow > 0 && data.outflow === 0
                    ? `+${formatCurrency(data.inflow)}`
                    : `${data.net > 0 ? "+" : ""}${formatCurrency(data.net)}`
                  : `${data.net > 0 ? "+" : ""}${formatCurrency(data.net)}`}
              </div>
            </div>

            {/* Sub-Metrics Row */}
            {data.isCategoryFiltered ? (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="bg-[#15182b]/80 border border-white/5 rounded-2xl p-3">
                  <div className="text-[11px] text-slate-400 mb-1">Monthly Average</div>
                  <div className="text-base sm:text-lg font-bold text-white">
                    {(() => {
                      const avg = data.monthlyAverageOutflow ?? (data.outflow / (timeframe === "monthly" ? 1 : 12));
                      return avg > 0 ? `-${formatCurrency(avg)}` : formatCurrency(0);
                    })()}
                    <span className="text-xs font-normal text-slate-400">/mo</span>
                  </div>
                </div>

                <div className="bg-[#15182b]/80 border border-white/5 rounded-2xl p-3">
                  <div className="text-[11px] text-slate-400 mb-1">vs. Prior Year Pace</div>
                  <div className="text-base sm:text-lg font-bold flex items-center gap-1">
                    {data.yoyPaceChangePercent !== null && data.yoyPaceChangePercent !== undefined ? (
                      (() => {
                        const pace = Math.abs(data.yoyPaceChangePercent) < 0.005 ? 0 : data.yoyPaceChangePercent;
                        return (
                          <>
                            {pace <= 0 ? (
                              <TrendingDown className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <TrendingUp className="w-4 h-4 text-rose-400" />
                            )}
                            <span
                              className={
                                pace <= 0
                                  ? "text-emerald-400"
                                  : "text-rose-400"
                              }
                            >
                              {pace > 0 ? "+" : ""}
                              {pace}%
                            </span>
                          </>
                        );
                      })()
                    ) : (
                      <span className="text-slate-400 text-sm font-normal">Baseline year</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-2">
                {/* Inflow Card */}
                <div className="bg-[#15182b]/80 border border-white/5 rounded-2xl p-3 flex flex-col justify-between">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1">
                    <span className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </span>
                    <span>Total In</span>
                  </div>
                  <div className="text-base sm:text-lg font-bold text-emerald-400">
                    {data.inflow > 0 ? `+${formatCurrency(data.inflow)}` : formatCurrency(0)}
                  </div>
                </div>

                {/* Outflow Card */}
                <div className="bg-[#15182b]/80 border border-white/5 rounded-2xl p-3 flex flex-col justify-between">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1">
                    <span className="p-1 rounded-lg bg-rose-500/10 text-rose-400">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </span>
                    <span>Total Out</span>
                  </div>
                  <div className="text-base sm:text-lg font-bold text-rose-400">
                    {data.outflow > 0 ? `-${formatCurrency(data.outflow)}` : formatCurrency(0)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 5. Horizontal Month-Over-Month Comparison Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white">
                  {timeframe === "yearly"
                    ? "Year-Over-Year Comparison"
                    : "Month-Over-Month Comparison"}
                </h2>
              </div>
            </div>

            {/* Scrollable Horizontal Track */}
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              className="overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-none flex gap-2.5"
            >
              {loading && data.timeframe !== timeframe ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex-shrink-0 w-24 sm:w-28 p-3 rounded-2xl border border-white/5 bg-[#15182b]/50 animate-pulse flex flex-col items-center justify-between h-[120px]"
                  >
                    <div className="h-3 w-10 bg-white/10 rounded mb-2" />
                    <div className="h-10 w-4 bg-white/10 rounded-full my-1" />
                    <div className="h-3 w-12 bg-white/10 rounded mt-2" />
                  </div>
                ))
              ) : (
                comparisonMonths.map((m) => {
                const isCurrent =
                  timeframe === "monthly"
                    ? m.month === (selectedMonth || data.selectedPeriod)
                    : timeframe === "yearly"
                    ? m.month === (selectedYear || data.selectedPeriod)
                    : false;

                const safeNet = Math.abs(m.net) < 0.005 ? 0 : m.net;
                const safeOutflow = Math.abs(m.outflow) < 0.005 ? 0 : m.outflow;
                const safeInflow = Math.abs(m.inflow) < 0.005 ? 0 : m.inflow;

                // Scale bar heights based on maxComparisonVal (max 48px, minimum 4px if >0, 1px if 0)
                const inBarH =
                  safeInflow <= 0
                    ? 1
                    : Math.max(4, Math.min(48, Math.round((safeInflow / maxComparisonVal) * 48)));
                const outBarH =
                  safeOutflow <= 0
                    ? 1
                    : Math.max(4, Math.min(48, Math.round((safeOutflow / maxComparisonVal) * 48)));

                const isCatFiltered = data.isCategoryFiltered || selectedCategories.length > 0;
                const isAccFiltered = Boolean(data.isAccountFiltered) || selectedAccountIds.length > 0;

                // Determine display amount and pill styling reflecting active filters
                let pillText = formatCurrency(0, true);
                let pillClass = "bg-slate-500/10 text-slate-300";

                if (isCatFiltered) {
                  if (safeOutflow > 0 && safeInflow === 0) {
                    pillText = `-${formatCurrency(safeOutflow, true)}`;
                    pillClass = isCurrent
                      ? "bg-amber-500/25 text-amber-200 border border-amber-400/60"
                      : "bg-amber-500/15 text-amber-300 border border-amber-400/30";
                  } else if (safeInflow > 0 && safeOutflow === 0) {
                    pillText = `+${formatCurrency(safeInflow, true)}`;
                    pillClass = isCurrent
                      ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/60"
                      : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20";
                  } else if (safeNet > 0) {
                    pillText = `+${formatCurrency(safeNet, true)}`;
                    pillClass = isCurrent
                      ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/60"
                      : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20";
                  } else if (safeNet < 0) {
                    pillText = `-${formatCurrency(Math.abs(safeNet), true)}`;
                    pillClass = isCurrent
                      ? "bg-rose-500/25 text-rose-200 border border-rose-400/60"
                      : "bg-rose-500/10 text-rose-300 border border-rose-500/20";
                  } else {
                    pillText = formatCurrency(0, true);
                    pillClass = isCurrent
                      ? "bg-slate-500/20 text-slate-200 border border-slate-400/30"
                      : "bg-slate-500/10 text-slate-300";
                  }
                } else if (isAccFiltered) {
                  if (safeOutflow > 0 && safeInflow === 0) {
                    pillText = `-${formatCurrency(safeOutflow, true)}`;
                    pillClass = isCurrent
                      ? "bg-rose-500/25 text-rose-200 border border-rose-400/60"
                      : "bg-rose-500/10 text-rose-300 border border-rose-500/20";
                  } else if (safeInflow > 0 && safeOutflow === 0) {
                    pillText = `+${formatCurrency(safeInflow, true)}`;
                    pillClass = isCurrent
                      ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/60"
                      : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20";
                  } else if (safeNet > 0) {
                    pillText = `+${formatCurrency(safeNet, true)}`;
                    pillClass = isCurrent
                      ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/60"
                      : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20";
                  } else if (safeNet < 0) {
                    pillText = `-${formatCurrency(Math.abs(safeNet), true)}`;
                    pillClass = isCurrent
                      ? "bg-rose-500/25 text-rose-200 border border-rose-400/60"
                      : "bg-rose-500/10 text-rose-300 border border-rose-500/20";
                  } else {
                    pillText = formatCurrency(0, true);
                    pillClass = isCurrent
                      ? "bg-slate-500/20 text-slate-200 border border-slate-400/30"
                      : "bg-slate-500/10 text-slate-300";
                  }
                } else {
                  // Unfiltered (overall cashflow)
                  if (safeNet > 0) {
                    pillText = `+${formatCurrency(safeNet, true)}`;
                    pillClass = isCurrent
                      ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/60"
                      : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20";
                  } else if (safeNet < 0) {
                    pillText = `-${formatCurrency(Math.abs(safeNet), true)}`;
                    pillClass = isCurrent
                      ? "bg-rose-500/25 text-rose-200 border border-rose-400/60"
                      : "bg-rose-500/10 text-rose-300 border border-rose-500/20";
                  } else {
                    pillText = formatCurrency(0, true);
                    pillClass = isCurrent
                      ? "bg-slate-500/20 text-slate-200 border border-slate-400/30"
                      : "bg-slate-500/10 text-slate-300";
                  }
                }

                return (
                  <div
                    key={m.month}
                    onClick={() => {
                      if (carouselRef.current) {
                        scrollLeftRef.current = carouselRef.current.scrollLeft;
                      }
                      if (timeframe === "monthly") {
                        setSelectedMonth(m.month);
                      } else if (timeframe === "yearly") {
                        setSelectedYear(m.month);
                      }
                    }}
                    className={`flex-shrink-0 w-24 sm:w-28 p-3 rounded-2xl cursor-pointer flex flex-col items-center justify-between border ${
                      isCurrent
                        ? "bg-[#262b48] border-cyan-400 shadow-lg shadow-cyan-500/20 ring-1 ring-cyan-400"
                        : "bg-[#15182b]/80 border-white/5 hover:border-white/20 hover:bg-[#1c223a]"
                    }`}
                  >
                    <span
                      className={`text-xs font-bold mb-2 ${
                        isCurrent ? "text-cyan-300" : "text-slate-400"
                      }`}
                    >
                      {m.label}
                    </span>

                    {/* Visual Bars Container: Always show both In (Green) and Out (Red) */}
                    <div className="h-12 flex items-end justify-center gap-1.5 my-1">
                      <div
                        style={{ height: `${inBarH}px` }}
                        className="w-2.5 rounded-full bg-emerald-400 transition-all"
                        title={`Inflow: ${formatCurrency(m.inflow || 0)}`}
                      />
                      <div
                        style={{ height: `${outBarH}px` }}
                        className="w-2.5 rounded-full bg-rose-500 transition-all"
                        title={`Outflow: ${formatCurrency(m.outflow || 0)}`}
                      />
                    </div>

                    {/* Value Pill reflecting active filters */}
                    <div
                      className={`mt-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-center w-full truncate ${pillClass}`}
                    >
                      {pillText}
                    </div>

                    {/* Micro subtext */}
                    <div className="text-[9px] text-slate-500 mt-1">
                      {m.txCount} txs
                    </div>
                  </div>
                );
              })
            )}
            </div>
          </div>

          {/* 6. Category Breakdown Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>
                  {data.isCategoryFiltered
                    ? `${data.filteredCategoryName} Subcategories`
                    : categoryTab === "outflow"
                    ? "Top Outflows"
                    : "Top Inflows"}
                </span>
              </h2>

              {!data.isCategoryFiltered && (
                <SlidingToggle
                  value={categoryTab}
                  onChange={(val) => setCategoryTab(val as "outflow" | "inflow")}
                  options={[
                    { id: "outflow", label: "Outflow", activeColor: "pink" },
                    { id: "inflow", label: "Inflow", activeColor: "emerald" },
                  ]}
                  size="sm"
                  shape="pill"
                  aria-label="Category flow type"
                />
              )}
            </div>

            {/* Category / Subcategory Rows */}
            <div className="space-y-2">
              {data.isCategoryFiltered ? (
                // Filtered Subcategories view
                data.topOutflows[0]?.subcategories.length > 0 ? (
                  data.topOutflows[0].subcategories.map((sub, idx) => {
                    const color = getCategoryColor(idx);
                    const SubIcon = getCategoryIcon(sub.icon || data.categoriesMeta?.[sub.name]?.icon || sub.name);
                    return (
                      <div
                        key={sub.name}
                        onClick={() => {
                          if (onNavigateToTransactions) {
                            const { startDate, endDate } = getDateRangeForPeriod(
                              data.selectedPeriod,
                              timeframe
                            );
                            const acc =
                              selectedAccountIds.length === 1
                                ? data.accounts.find((a) => a.id === selectedAccountIds[0])
                                : undefined;
                            onNavigateToTransactions({
                              category: sub.name,
                              type: "expense",
                              startDate,
                              endDate,
                              accountId: selectedAccountIds.length === 1 ? selectedAccountIds[0] : undefined,
                              title: `${sub.name} (${data.periodLabel || data.selectedPeriod})`,
                              subtitle: acc ? `${getAccountDisplayName(acc)}` : undefined,
                            });
                          }
                        }}
                        className="glass-card rounded-2xl p-3 sm:p-3.5 flex items-center justify-between gap-3 border border-white/5 hover:border-cyan-400/30 hover:bg-[#1a1e36] transition-all cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className={`p-2 rounded-xl ${color.bg} ${color.text} flex-shrink-0 group-hover:scale-105 transition-transform`}>
                            <SubIcon className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-semibold text-white truncate group-hover:text-cyan-300 transition-colors">
                                  {sub.name}
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 transition-colors shrink-0" />
                              </div>
                              <span className="text-xs sm:text-sm font-bold text-white ml-2">
                                {sub.amount > 0 ? `-${formatCurrency(sub.amount)}` : formatCurrency(0)}
                              </span>
                            </div>
                            {/* Progress bar */}
                            <div className="w-full bg-[#15182b] h-1.5 rounded-full overflow-hidden">
                              <div
                                style={{ width: `${sub.percentage}%` }}
                                className={`h-full rounded-full ${color.bar}`}
                              />
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1 flex justify-between">
                              <span>{sub.count} transactions</span>
                              <span>{sub.percentage}% of category</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-6 text-center glass-card rounded-2xl text-slate-400 text-xs">
                    No detailed subcategory entries found for this period.
                  </div>
                )
              ) : (
                // Full Categorical List
                (categoryTab === "outflow" ? data.topOutflows : data.topInflows).map(
                  (cat, idx) => {
                    const Icon = getCategoryIcon(cat.icon || data.categoriesMeta?.[cat.category]?.icon || cat.category);
                    const color = getCategoryColor(idx);
                    return (
                      <div
                        key={cat.category}
                        onClick={() => {
                          if (onNavigateToTransactions) {
                            const { startDate, endDate } = getDateRangeForPeriod(
                              data.selectedPeriod,
                              timeframe
                            );
                            const acc =
                              selectedAccountIds.length === 1
                                ? data.accounts.find((a) => a.id === selectedAccountIds[0])
                                : undefined;
                            onNavigateToTransactions({
                              category: cat.category,
                              type: categoryTab === "outflow" ? "expense" : "income",
                              startDate,
                              endDate,
                              accountId: selectedAccountIds.length === 1 ? selectedAccountIds[0] : undefined,
                              title: `${cat.category} (${data.periodLabel || data.selectedPeriod})`,
                              subtitle: acc ? `${getAccountDisplayName(acc)}` : undefined,
                            });
                          }
                        }}
                        className="glass-card rounded-2xl p-3 sm:p-3.5 flex items-center justify-between gap-3 border border-white/5 hover:border-cyan-400/30 hover:bg-[#1a1e36] transition-all cursor-pointer group"
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div
                            className={`p-2 rounded-xl ${color.bg} ${color.text} flex-shrink-0 group-hover:scale-105 transition-transform`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-semibold text-white truncate group-hover:text-cyan-300 transition-colors">
                                  {cat.category}
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 transition-colors shrink-0" />
                                {categoryTab === "outflow" && cat.subcategories && cat.subcategories.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedCategories([cat.category]);
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-cyan-500/20 text-[9px] text-slate-400 hover:text-cyan-300 transition-all border border-white/5"
                                    title="View subcategories breakdown"
                                  >
                                    {cat.subcategories.length} subcategories
                                  </button>
                                )}
                              </div>
                              <span
                                className={`text-xs sm:text-sm font-bold ml-2 ${
                                  categoryTab === "outflow"
                                    ? "text-white"
                                    : "text-emerald-400"
                                }`}
                              >
                                {categoryTab === "outflow" ? "-" : "+"}
                                {formatCurrency(cat.amount)}
                              </span>
                            </div>
                            {/* Progress bar */}
                            <div className="w-full bg-[#15182b] h-1.5 rounded-full overflow-hidden">
                              <div
                                style={{ width: `${cat.percentage}%` }}
                                className={`h-full rounded-full ${
                                  categoryTab === "outflow" ? color.bar : "bg-emerald-400"
                                }`}
                              />
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1 flex justify-between">
                              <span>{cat.count} transactions</span>
                              <span>{cat.percentage}% of total</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }
                )
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* 7. Filter Bottom Sheet / Modal */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-md bg-[#13182b] border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Handle for mobile */}
            <div className="w-10 h-1 bg-slate-600 rounded-full mx-auto sm:hidden mb-2" />

            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-lg font-bold text-white">Filter Breakdown</h2>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    setSelectedAccountIds([]);
                    setSelectedCategories([]);
                  }}
                  className="text-xs font-semibold text-cyan-400 hover:underline flex items-center gap-1 p-1"
                  title="Reset filters"
                  aria-label="Reset filters"
                >
                  <RotateCcw className="w-4 h-4 sm:hidden" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
                <button
                  onClick={() => setIsFilterModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Time Horizon Selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300">Time Horizon</label>
              <SlidingToggle
                value={timeframe}
                onChange={handleTimeframeChange}
                options={[
                  { id: "monthly", label: "Monthly" },
                  { id: "yearly", label: "Yearly" },
                ]}
                fullWidth
                size="md"
                shape="rounded"
                activeColor="cyan"
              />
            </div>

            {/* Filter by Account */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Filter by Account</label>
                {selectedAccountIds.length > 0 && (
                  <span className="text-[11px] text-cyan-400 font-medium">
                    {selectedAccountIds.length} selected
                  </span>
                )}
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                <div
                  onClick={() => setSelectedAccountIds([])}
                  className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    selectedAccountIds.length === 0
                      ? "bg-cyan-500/15 border-cyan-400/50 text-white"
                      : "bg-[#15182b] border-white/5 text-slate-400 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-medium">
                    {selectedAccountIds.length === 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-600" />
                    )}
                    <span>All Accounts</span>
                  </div>
                </div>

                {data?.accounts.map((acc) => {
                  const isSelected = selectedAccountIds.includes(acc.id);
                  return (
                    <div
                      key={acc.id}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedAccountIds(selectedAccountIds.filter((id) => id !== acc.id));
                        } else {
                          setSelectedAccountIds([...selectedAccountIds, acc.id]);
                        }
                      }}
                      className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        isSelected
                          ? "bg-cyan-500/15 border-cyan-400/50 text-white"
                          : "bg-[#15182b] border-white/5 text-slate-400 hover:text-white"
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-medium truncate">
                        {isSelected ? (
                          <CheckCircle2 className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-600 flex-shrink-0" />
                        )}
                        <span className="truncate" title={getAccountDisplayName(acc)}>
                          {getAccountDisplayName(acc)} {acc.mask ? `(*${acc.mask})` : ""}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-slate-300 ml-2">
                        {formatCurrency(acc.currentBalance)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Filter by Category */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Filter by Category</label>
                {selectedCategories.length > 0 && (
                  <span className="text-[11px] text-amber-400 font-medium">
                    {selectedCategories.length} selected
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                <button
                  onClick={() => setSelectedCategories([])}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                    selectedCategories.length === 0
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-300"
                      : "bg-[#15182b] border-white/5 text-slate-400 hover:text-white"
                  }`}
                >
                  All Categories
                </button>
                {data?.allCategories.map((c) => {
                  const isSelected = selectedCategories.includes(c);
                  const Icon = getCategoryIcon(data?.categoriesMeta?.[c]?.icon || c);
                  return (
                    <button
                      key={c}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedCategories(selectedCategories.filter((cat) => cat !== c));
                        } else {
                          setSelectedCategories([...selectedCategories, c]);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 ${
                        isSelected
                          ? "bg-amber-500/20 border-amber-400 text-amber-300"
                          : "bg-[#15182b] border-white/5 text-slate-400 hover:text-white"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 opacity-70" />
                      <span>{c}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Apply Button */}
            <button
              onClick={() => setIsFilterModalOpen(false)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 text-slate-950 font-bold text-sm shadow-lg shadow-cyan-500/25 hover:opacity-95 active:scale-98 transition-all"
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
