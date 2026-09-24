"use client";

import React from "react";
import { FinancialStats } from "@/lib/db/types";
import { Landmark, Home } from "lucide-react";

interface NetWorthHeroProps {
  stats: FinancialStats | null;
  loading: boolean;
}

export function NetWorthHero({ stats, loading }: NetWorthHeroProps) {
  if (!stats) {
    return (
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-4 sm:p-6 border border-white/10 shadow-2xl animate-pulse">
        <div className="h-28 rounded-2xl bg-white/5" />
      </div>
    );
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const isNetWorthPositive = stats.netWorth >= 0;
  const totalBalanceSheet = stats.totalAssets + stats.totalLiabilities;
  const assetsPercentage =
    totalBalanceSheet > 0 ? Math.round((stats.totalAssets / totalBalanceSheet) * 100) : 50;
  const liabilitiesPercentage =
    totalBalanceSheet > 0 ? Math.round((stats.totalLiabilities / totalBalanceSheet) * 100) : 50;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-4 sm:p-6 border border-white/10 shadow-2xl transition-opacity duration-300 ${
        loading ? "opacity-85" : "opacity-100"
      }`}
    >
      {/* Background glowing ambient light blobs */}
      <div className="absolute top-0 right-1/4 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute bottom-0 left-1/4 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none -z-10" />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
        {/* Net Worth Display */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Total Net Worth
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-cyan-500/15 border border-cyan-400/25 text-cyan-300">
              Global Balance Sheet
            </span>
          </div>

          <div className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white flex items-baseline gap-2">
            <span className={isNetWorthPositive ? "text-white" : "text-amber-300"}>
              {formatCurrency(stats.netWorth)}
            </span>
          </div>

          <p className="text-xs text-white/50">
            Total Assets ({formatCurrency(stats.totalAssets)}) minus Total Debt ({formatCurrency(stats.totalLiabilities)}) across all connected institutions.
          </p>
        </div>

        {/* Balance Sheet Dual Blocks (Assets vs Liabilities) */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 pt-1 lg:pt-0">
          {/* Total Assets Block */}
          <div className="rounded-xl sm:rounded-2xl bg-white/[0.04] border border-white/10 p-3 sm:p-4 space-y-1 sm:space-y-1.5 min-w-[140px] sm:min-w-[190px]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                Total Assets
              </span>
              <Landmark className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-base sm:text-2xl font-bold text-white tracking-tight">
              {formatCurrency(stats.totalAssets)}
            </div>
            <div className="text-[10px] text-white/60 space-y-0.5 pt-1 border-t border-white/5">
              <div className="flex justify-between">
                <span>Liquid Cash</span>
                <span className="text-white/80 font-mono">{formatCurrency(stats.cashAssets)}</span>
              </div>
              <div className="flex justify-between">
                <span>Investments</span>
                <span className="text-white/80 font-mono">{formatCurrency(stats.investmentAssets)}</span>
              </div>
            </div>
          </div>

          {/* Total Debt Block */}
          <div className="rounded-xl sm:rounded-2xl bg-white/[0.04] border border-white/10 p-3 sm:p-4 space-y-1 sm:space-y-1.5 min-w-[140px] sm:min-w-[190px]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-semibold text-rose-400 uppercase tracking-wider">
                Total Debt
              </span>
              <Home className="w-3.5 h-3.5 text-rose-400" />
            </div>
            <div className="text-base sm:text-2xl font-bold text-white tracking-tight">
              {formatCurrency(stats.totalLiabilities)}
            </div>
            <div className="text-[10px] text-white/60 space-y-0.5 pt-1 border-t border-white/5">
              <div className="flex justify-between">
                <span>Mortgages</span>
                <span className="text-white/80 font-mono">{formatCurrency(stats.mortgageDebt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Loans & Cards</span>
                <span className="text-white/80 font-mono">
                  {formatCurrency(stats.otherDebt + stats.creditDebt)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Proportional Balance Sheet Progress Bar */}
      {totalBalanceSheet > 0 && (
        <div className="mt-4 pt-3 border-t border-white/5">
          <div className="flex justify-between text-[10px] sm:text-xs text-white/50 mb-1.5 font-medium">
            <span>Assets {assetsPercentage}% ({formatCurrency(stats.totalAssets)})</span>
            <span>Debt Ratio {liabilitiesPercentage}% ({formatCurrency(stats.totalLiabilities)})</span>
          </div>
          <div className="h-2 sm:h-2.5 w-full rounded-full bg-white/5 flex overflow-hidden p-0.5 gap-1">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-all duration-700 ease-out"
              style={{ width: `${Math.max(assetsPercentage, 4)}%` }}
            />
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all duration-700 ease-out"
              style={{ width: `${Math.max(liabilitiesPercentage, 4)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
