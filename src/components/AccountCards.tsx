"use client";

import React from "react";
import { Account } from "@/lib/db/types";
import { Layers } from "lucide-react";

interface AccountCardsProps {
  accounts: Account[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  loading: boolean;
}

export function AccountCards({
  accounts,
  selectedAccountId,
  onSelectAccount,
  loading,
}: AccountCardsProps) {
  if (loading) {
    return (
      <div className="flex items-stretch gap-3 overflow-x-auto p-1.5 -m-1.5 no-scrollbar animate-pulse">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="flex-1 min-w-[160px] sm:min-w-[180px] h-[92px] rounded-2xl bg-white/5"
          />
        ))}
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

  const creditAccounts = accounts.filter((a) => a.type === "credit");
  const otherAccounts = accounts.filter((a) => a.type !== "credit");
  const totalCreditBalance = creditAccounts.reduce((sum, a) => sum + a.current_balance, 0);

  return (
    <div className="flex items-stretch gap-3 overflow-x-auto p-1.5 -m-1.5 scroll-smooth snap-x no-scrollbar">
      {/* All Cards / Global View Card */}
      <button
        onClick={() => onSelectAccount("all")}
        className={`flex-1 min-w-[160px] sm:min-w-[180px] h-[92px] rounded-2xl p-3 text-left relative overflow-hidden transition-all duration-200 snap-start flex flex-col justify-between cursor-pointer border ${
          selectedAccountId === "all"
            ? "border-cyan-400 ring-2 ring-cyan-400/40 bg-gradient-to-br from-[#1E2542] via-[#161B33] to-[#0E1224] shadow-lg shadow-cyan-500/20 opacity-100"
            : "border-white/10 opacity-70 hover:opacity-95 hover:border-white/25 bg-[#13182C]"
        }`}
      >
        <div className="h-6 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-cyan-300" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-200">
              All Cards
            </span>
          </div>
          <span className="h-5 px-1.5 rounded-md bg-white/10 flex items-center text-[10px] text-white/80 font-mono font-medium">
            {creditAccounts.length}
          </span>
        </div>

        <div className="space-y-0.5">
          <div className="text-lg sm:text-xl font-black tracking-tight text-white leading-tight">
            {formatCurrency(totalCreditBalance)}
          </div>
          <div className="text-[10px] text-white/50 font-medium">Total Balance</div>
        </div>
      </button>

      {/* Individual Compact Credit Cards */}
      {creditAccounts.map((account) => {
        const isSelected = selectedAccountId === account.id;
        const gradient = account.color_gradient || "from-cyan-400 via-teal-500 to-emerald-500";

        return (
          <button
            key={account.id}
            onClick={() => onSelectAccount(account.id)}
            className={`flex-1 min-w-[160px] sm:min-w-[180px] h-[92px] rounded-2xl p-3 text-left relative overflow-hidden transition-all duration-200 snap-start flex flex-col justify-between cursor-pointer border ${
              isSelected
                ? "border-white ring-2 ring-white/50 shadow-xl opacity-100"
                : "border-white/10 opacity-70 hover:opacity-95 hover:border-white/30"
            } bg-gradient-to-br ${gradient} text-white shadow-md`}
          >
            {/* Subtle glass overlay texture */}
            <div className="absolute inset-0 bg-black/15 pointer-events-none" />

            <div className="relative z-10 h-6 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/95 truncate max-w-[105px] drop-shadow-sm">
                {account.name}
              </span>
              <span className="h-5 px-1.5 rounded-md bg-black/25 flex items-center text-[10px] font-mono font-semibold text-white/90">
                ••{account.mask || "00"}
              </span>
            </div>

            <div className="relative z-10 space-y-0.5">
              <div className="text-lg sm:text-xl font-black tracking-tight text-white drop-shadow-sm leading-tight">
                {formatCurrency(account.current_balance)}
              </div>
              <div className="text-[10px] text-white/80 font-medium truncate">
                {account.limit_amount
                  ? `Limit ${formatCurrency(account.limit_amount)}`
                  : "No Preset Limit"}
              </div>
            </div>
          </button>
        );
      })}

      {/* Other Accounts (Checking / Savings) */}
      {otherAccounts.map((account) => {
        const isSelected = selectedAccountId === account.id;
        return (
          <button
            key={account.id}
            onClick={() => onSelectAccount(account.id)}
            className={`flex-1 min-w-[160px] sm:min-w-[180px] h-[92px] rounded-2xl p-3 text-left relative overflow-hidden transition-all duration-200 snap-start flex flex-col justify-between cursor-pointer border ${
              isSelected
                ? "border-emerald-400 ring-2 ring-emerald-400/40 shadow-xl shadow-emerald-500/20 opacity-100"
                : "border-emerald-500/20 opacity-70 hover:opacity-95 hover:border-emerald-500/40"
            } bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900 text-white`}
          >
            <div className="h-6 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/95 truncate max-w-[105px]">
                {account.name}
              </span>
              <span className="h-5 px-1.5 rounded-md bg-black/25 flex items-center text-[10px] font-mono font-semibold text-emerald-200">
                ••{account.mask || "00"}
              </span>
            </div>

            <div className="space-y-0.5">
              <div className="text-lg sm:text-xl font-black tracking-tight text-white leading-tight">
                {formatCurrency(account.current_balance)}
              </div>
              <div className="text-[10px] text-emerald-200/80 font-medium uppercase truncate">
                {account.subtype || "Bank Account"}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
