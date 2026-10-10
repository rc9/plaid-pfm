"use client";

import React from "react";
import { FinancialStats } from "@/lib/db/types";
import { AccountTypeFilter } from "./AccountCards";
import { formatCurrency } from "@/lib/format";
import { getAccountDisplayName } from "@/lib/dashboard-helpers";
import {
  TrendingDown,
  TrendingUp,
  CreditCard,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  X,
  Layers,
} from "lucide-react";

interface OverviewMetricsProps {
  stats: FinancialStats | null;
  loading: boolean;
  selectedAccountId?: string;
  selectedAccountType?: AccountTypeFilter;
  onClearAccountFilter?: () => void;
  onResetAllFilters?: () => void;
}

export function OverviewMetrics({
  stats,
  loading,
  selectedAccountId = "all",
  selectedAccountType = "all",
  onClearAccountFilter,
  onResetAllFilters,
}: OverviewMetricsProps) {
  // Only render skeleton on initial load when stats is completely null
  if (!stats) {
    return (
      <div className="space-y-3 sm:space-y-4 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 sm:h-32 rounded-2xl sm:rounded-3xl glass-card bg-white/5" />
          ))}
        </div>
        <div className="h-24 rounded-2xl sm:rounded-3xl glass-card bg-white/5" />
      </div>
    );
  }

  const isNetPositive = stats.netCashflow >= 0;

  const selectedAccount =
    selectedAccountId && selectedAccountId !== "all"
      ? stats.accounts.find((a) => a.accountId === selectedAccountId)
      : null;

  // Helper for the 4th card (Balance or Debt for this specific selection)
  const getFourthCardData = () => {
    if (selectedAccount) {
      return {
        label: "Balance",
        amount: selectedAccount.currentBalance,
        subtitle: selectedAccount.subtype || selectedAccount.type,
      };
    }

    if (selectedAccountType === "investment") {
      return {
        label: "Investments",
        amount: stats.investmentAssets,
        subtitle: "Total Portfolio Value",
      };
    }

    if (selectedAccountType === "depository") {
      return {
        label: "Liquid Cash",
        amount: stats.cashAssets,
        subtitle: "Checking & Savings",
      };
    }

    if (selectedAccountType === "loan") {
      return {
        label: "Total Debt",
        amount: stats.mortgageDebt + stats.otherDebt,
        subtitle: "Mortgages & Loans",
      };
    }

    // Default or credit
    return {
      label: "Credit Debt",
      amount: stats.creditDebt,
      subtitle: "Revolving Debt",
    };
  };

  const fourthCard = getFourthCardData();

  const getTypeLabel = (type: AccountTypeFilter) => {
    if (type === "depository") return "Cash & Savings";
    if (type === "investment") return "Investments";
    if (type === "credit") return "Credit Cards";
    if (type === "loan") return "Loans & Mortgages";
    return "All Accounts";
  };

  return (
    <div
      className={`space-y-3 sm:space-y-4 transition-opacity duration-300 ${
        loading ? "opacity-75" : "opacity-100"
      }`}
    >
      {/* Contextual Activity Bar */}
      {selectedAccount ? (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-2xl bg-white/[0.04] border border-cyan-400/20 text-xs shadow-sm">
          <div className="flex items-center gap-2 truncate">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse flex-shrink-0" />
            <span className="text-white/60">Filtered by account:</span>
            <span className="font-bold text-white truncate" title={getAccountDisplayName(selectedAccount)}>
              {getAccountDisplayName(selectedAccount)}
            </span>
            <span className="text-white/40 hidden sm:inline">•</span>
            <span className="text-cyan-300 font-mono font-medium hidden sm:inline">
              Balance: {formatCurrency(selectedAccount.currentBalance)}
            </span>
            {stats.periodLabel && (
              <>
                <span className="text-white/40 hidden md:inline">•</span>
                <span className="text-white/60 hidden md:inline">{stats.periodLabel}</span>
              </>
            )}
          </div>

          {onClearAccountFilter && (
            <button
              onClick={onClearAccountFilter}
              className="flex items-center gap-1 ml-2 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white text-[11px] font-medium transition-all cursor-pointer flex-shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Show All {getTypeLabel(selectedAccountType)}</span>
            </button>
          )}
        </div>
      ) : selectedAccountType !== "all" ? (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-2xl bg-white/[0.04] border border-cyan-400/20 text-xs shadow-sm">
          <div className="flex items-center gap-2 truncate">
            <span className="w-2 h-2 rounded-full bg-cyan-400 flex-shrink-0" />
            <span className="text-white/60">Filtered by type:</span>
            <span className="font-bold text-cyan-300 truncate">
              All {getTypeLabel(selectedAccountType)}
            </span>
            <span className="text-white/40 hidden sm:inline">•</span>
            <span className="text-white/60 hidden sm:inline">
              Totals below reflect only {getTypeLabel(selectedAccountType).toLowerCase()}{stats.periodLabel ? ` for ${stats.periodLabel}` : ""}
            </span>
          </div>

          {onResetAllFilters && (
            <button
              onClick={onResetAllFilters}
              className="flex items-center gap-1 ml-2 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white text-[11px] font-medium transition-all cursor-pointer flex-shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Reset to All Accounts</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between text-xs text-white/50 px-1">
          <div className="flex items-center gap-1.5 font-medium">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>Monthly Cashflow & Outflows (All Accounts){stats.periodLabel ? ` • ${stats.periodLabel}` : ""}</span>
          </div>
          <span>Updated in real-time</span>
        </div>
      )}

      {/* 4 Key Cashflow Metric Cards: 2-column on mobile, 4-column on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Total Spent */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-3 sm:p-5 group hover:border-rose-500/30 transition-all flex flex-col justify-between">
          <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-rose-500/10 rounded-full blur-2xl group-hover:bg-rose-500/20 transition-all pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-white/50 truncate">
              Spent
            </span>
            <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-rose-500/15 flex items-center justify-center text-rose-400 flex-shrink-0">
              <ArrowDownRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="mt-2 sm:mt-3">
            <div className="text-lg sm:text-2xl font-black tracking-tight text-white transition-all duration-200">
              {formatCurrency(stats.totalSpend)}
            </div>
            <div className="flex items-center gap-1 mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-rose-400/90 truncate">
              <TrendingDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 flex-shrink-0" />
              <span className="truncate">Outflows</span>
            </div>
          </div>
        </div>

        {/* Total Income */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-3 sm:p-5 group hover:border-emerald-500/30 transition-all flex flex-col justify-between">
          <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-emerald-500/10 rounded-full blur-2xl group-hover:bg-emerald-500/20 transition-all pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-white/50 truncate">
              Income
            </span>
            <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400 flex-shrink-0">
              <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="mt-2 sm:mt-3">
            <div className="text-lg sm:text-2xl font-black tracking-tight text-white transition-all duration-200">
              {formatCurrency(stats.totalIncome)}
            </div>
            <div className="flex items-center gap-1 mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-emerald-400/90 truncate">
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
              <span className="truncate">Income & Yield</span>
            </div>
          </div>
        </div>

        {/* Net Cashflow */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-3 sm:p-5 group hover:border-cyan-500/30 transition-all flex flex-col justify-between">
          <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-cyan-500/10 rounded-full blur-2xl group-hover:bg-cyan-500/20 transition-all pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-white/50 truncate">
              Net Cashflow
            </span>
            <div
              className={`w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center flex-shrink-0 ${
                isNetPositive ? "bg-cyan-500/15 text-cyan-400" : "bg-amber-500/15 text-amber-400"
              }`}
            >
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="mt-2 sm:mt-3">
            <div
              className={`text-lg sm:text-2xl font-black tracking-tight truncate transition-all duration-200 ${
                isNetPositive ? "text-cyan-300" : "text-amber-300"
              }`}
            >
              {stats.netCashflow > 0 ? "+" : ""}
              {formatCurrency(stats.netCashflow)}
            </div>
            <div className="flex items-center gap-1 mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-white/50 truncate">
              <span className="truncate">{isNetPositive ? "Cash Surplus" : "Cash Deficit"}</span>
            </div>
          </div>
        </div>

        {/* 4th Card: Balance / Debt for current selection */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-3 sm:p-5 group hover:border-purple-500/30 transition-all flex flex-col justify-between">
          <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-purple-500/10 rounded-full blur-2xl group-hover:bg-purple-500/20 transition-all pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-white/50 truncate">
              {fourthCard.label}
            </span>
            <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-purple-500/15 flex items-center justify-center text-purple-400 flex-shrink-0">
              <CreditCard className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="mt-2 sm:mt-3">
            <div className="text-lg sm:text-2xl font-black tracking-tight text-white transition-all duration-200">
              {formatCurrency(fourthCard.amount)}
            </div>
            <div className="flex items-center gap-1 mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-white/50 truncate">
              <span className="truncate">{fourthCard.subtitle}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Spending by Category Bar */}
      <div className="rounded-2xl sm:rounded-3xl glass-card p-3 sm:p-5 space-y-2 sm:space-y-3 min-h-[92px] transition-all duration-200">
        <div className="flex items-center justify-between text-[11px] sm:text-xs">
          <span className="font-semibold text-white/80">
            {selectedAccount
              ? `Spending by Category: ${getAccountDisplayName(selectedAccount)}`
              : selectedAccountType !== "all"
              ? `Spending by Category: ${getTypeLabel(selectedAccountType)}`
              : "Spending by Category"}
            {stats.periodLabel ? ` (${stats.periodLabel})` : ""}
          </span>
          <span className="text-white/40">
            {stats.categories.length > 0 ? `${stats.categories.length} categories` : "No spending recorded"}
          </span>
        </div>

        {stats.categories.length > 0 && stats.totalSpend > 0 ? (
          <>
            <div className="h-2 sm:h-3 w-full rounded-full bg-white/5 flex overflow-hidden p-0.5 gap-0.5 sm:gap-1">
              {stats.categories.slice(0, 6).map((cat, idx) => {
                const colors = [
                  "bg-cyan-400",
                  "bg-pink-500",
                  "bg-amber-400",
                  "bg-emerald-400",
                  "bg-indigo-400",
                  "bg-purple-400",
                ];
                const color = colors[idx % colors.length];
                return (
                  <div
                    key={cat.category}
                    className={`h-full rounded-full transition-all duration-500 ease-out ${color}`}
                    style={{ width: `${Math.max(cat.percentage, 4)}%` }}
                    title={`${cat.category}: ${formatCurrency(cat.amount)} (${cat.percentage}%)`}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-0.5">
              {stats.categories.slice(0, 5).map((cat, idx) => {
                const dotColors = [
                  "bg-cyan-400",
                  "bg-pink-500",
                  "bg-amber-400",
                  "bg-emerald-400",
                  "bg-indigo-400",
                ];
                return (
                  <div key={cat.category} className="flex items-center gap-1 text-[10px] sm:text-xs text-white/70">
                    <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${dotColors[idx % dotColors.length]}`} />
                    <span className="font-medium text-white/90 truncate max-w-[90px] sm:max-w-none">{cat.category}</span>
                    <span className="text-white/40">({cat.percentage}%)</span>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="text-xs text-white/40 italic py-1">
            No expenses found for the current selection.
          </div>
        )}
      </div>
    </div>
  );
}
