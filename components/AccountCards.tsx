"use client";

import React from "react";
import { Account } from "@/lib/db/types";
import { formatCurrency } from "@/lib/format";
import { getAccountDisplayName } from "@/lib/dashboard-helpers";
import { Layers, CreditCard, TrendingUp, Home, Wallet, Pencil } from "lucide-react";

export type AccountTypeFilter = "all" | "depository" | "investment" | "credit" | "loan";

interface AccountCardsProps {
  accounts: Account[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  selectedAccountType: AccountTypeFilter;
  onSelectAccountType: (type: AccountTypeFilter) => void;
  loading: boolean;
  onEditAccount?: (account: Account) => void;
}

export function AccountCards({
  accounts,
  selectedAccountId,
  onSelectAccount,
  selectedAccountType,
  onSelectAccountType,
  loading,
  onEditAccount,
}: AccountCardsProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        {/* Tab skeleton */}
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-7 w-20 rounded-xl bg-white/5 animate-pulse" />
          ))}
        </div>
        {/* Cards skeleton */}
        <div className="flex items-stretch gap-3 overflow-x-auto p-1.5 -m-1.5 no-scrollbar animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex-1 min-w-[170px] sm:min-w-[190px] h-[92px] rounded-2xl bg-white/5"
            />
          ))}
        </div>
      </div>
    );
  }

  // Group accounts
  const depositoryAccounts = accounts.filter((a) => a.type === "depository");
  const investmentAccounts = accounts.filter((a) => a.type === "investment");
  const creditAccounts = accounts.filter((a) => a.type === "credit");
  const loanAccounts = accounts.filter((a) => a.type === "loan");

  // Determine which accounts to display based on active tab
  let displayedAccounts: Account[] = [];
  if (selectedAccountType === "all") displayedAccounts = accounts;
  else if (selectedAccountType === "depository") displayedAccounts = depositoryAccounts;
  else if (selectedAccountType === "investment") displayedAccounts = investmentAccounts;
  else if (selectedAccountType === "credit") displayedAccounts = creditAccounts;
  else if (selectedAccountType === "loan") displayedAccounts = loanAccounts;

  // Category totals
  const totalBalanceForTab = displayedAccounts.reduce((sum, a) => {
    if (selectedAccountType === "all") {
      const type = (a.type || "").toLowerCase();
      if (type === "credit" || type === "loan") {
        return sum - (a.current_balance || 0);
      }
      return sum + (a.current_balance || 0);
    }
    return sum + (a.current_balance || 0);
  }, 0);

  // Tabs metadata
  const tabs: {
    id: AccountTypeFilter;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "all", label: "All Accounts", count: accounts.length, icon: Layers },
    { id: "depository", label: "Cash & Savings", count: depositoryAccounts.length, icon: Wallet },
    { id: "investment", label: "Investments", count: investmentAccounts.length, icon: TrendingUp },
    { id: "credit", label: "Credit Cards", count: creditAccounts.length, icon: CreditCard },
    { id: "loan", label: "Loans & Mortgages", count: loanAccounts.length, icon: Home },
  ];

  const handleTabClick = (tabId: AccountTypeFilter) => {
    onSelectAccountType(tabId);
    // When selecting one of the types, automatically set to the "all" option for that type
    onSelectAccount("all");
  };

  // Helper for subtitle
  const getAccountSubtitle = (a: Account) => {
    const type = (a.type || "").toLowerCase();
    const subtype = (a.subtype || "").toLowerCase();

    if (type === "credit") {
      return a.limit_amount ? `Limit ${formatCurrency(a.limit_amount)}` : "No Preset Limit";
    }
    if (type === "loan") {
      const accName = getAccountDisplayName(a).toLowerCase();
      if (subtype.includes("mortgage") || accName.includes("mortgage")) {
        return "30-Yr Fixed • Mortgage";
      }
      if (subtype.includes("student")) return "Student Loan Debt";
      if (subtype.includes("auto")) return "Auto Loan Debt";
      return "Fixed Debt / Loan";
    }
    if (type === "investment") {
      if (subtype.includes("401k")) return "Retirement 401(k)";
      if (subtype.includes("crypto")) return "Crypto Portfolio";
      if (subtype.includes("brokerage")) return "Taxable Brokerage";
      return "Investment Portfolio";
    }
    if (type === "depository") {
      if (subtype.includes("savings")) return "High-Yield Savings";
      return "Primary Checking";
    }
    return a.subtype || "Bank Account";
  };

  // Helper for gradient fallback
  const getGradient = (a: Account) => {
    if (a.color_gradient) return a.color_gradient;
    const type = (a.type || "").toLowerCase();
    const subtype = (a.subtype || "").toLowerCase();

    if (type === "depository") return "from-emerald-400 via-teal-500 to-cyan-600";
    if (type === "investment") return "from-blue-500 via-indigo-600 to-violet-700";
    if (type === "loan") {
      if (subtype.includes("mortgage")) return "from-rose-600 via-red-600 to-orange-700";
      return "from-orange-500 via-amber-600 to-stone-700";
    }
    return "from-cyan-400 via-teal-500 to-emerald-500";
  };

  const getAggregateCardTitle = () => {
    if (selectedAccountType === "all") return "All Accounts";
    if (selectedAccountType === "depository") return "All Cash & Savings";
    if (selectedAccountType === "investment") return "All Investments";
    if (selectedAccountType === "credit") return "All Credit Cards";
    if (selectedAccountType === "loan") return "All Loans & Debt";
    return "All";
  };

  return (
    <div className="space-y-2.5">
      {/* Pillar Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {tabs.map((tab) => {
          if (tab.count === 0 && tab.id !== "all") return null;
          const isActive = selectedAccountType === tab.id;
          const Icon = tab.icon;

          return (
            <button
              key={tab.id}
              onClick={() => handleTabClick(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                isActive
                  ? "bg-white/15 text-white border border-white/20 shadow-md shadow-cyan-500/10"
                  : "bg-white/[0.04] text-white/50 border border-transparent hover:text-white/80 hover:bg-white/[0.08]"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? "text-cyan-300" : "text-white/40"}`} />
              <span>{tab.label}</span>
              <span
                className={`ml-0.5 px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                  isActive ? "bg-cyan-500/20 text-cyan-200" : "bg-white/5 text-white/40"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Cards Row */}
      <div className="flex items-stretch gap-3 overflow-x-auto p-1.5 -m-1.5 scroll-smooth snap-x no-scrollbar min-h-[104px]">
        {/* Category Aggregate "All [Type]" Card */}
        <button
          onClick={() => onSelectAccount("all")}
          className={`flex-1 min-w-[170px] sm:min-w-[190px] h-[92px] rounded-2xl p-3 text-left relative overflow-hidden transition-all duration-200 snap-start flex flex-col justify-between cursor-pointer border ${
            selectedAccountId === "all"
              ? "border-cyan-400 ring-2 ring-cyan-400/40 bg-gradient-to-br from-[#1E2542] via-[#161B33] to-[#0E1224] shadow-lg shadow-cyan-500/20 opacity-100"
              : "border-white/10 opacity-70 hover:opacity-95 hover:border-white/25 bg-[#13182C]"
          }`}
        >
          <div className="h-6 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-cyan-300" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-200 truncate max-w-[115px]">
                {getAggregateCardTitle()}
              </span>
            </div>
            <span className="h-5 px-1.5 rounded-md bg-white/10 flex items-center text-[10px] text-white/80 font-mono font-medium">
              {displayedAccounts.length}
            </span>
          </div>

          <div className="space-y-0.5">
            <div className="text-lg sm:text-xl font-black tracking-tight text-white leading-tight">
              {formatCurrency(totalBalanceForTab)}
            </div>
            <div className="text-[10px] text-white/50 font-medium">
              {selectedAccountType === "all"
                ? "Net Portfolio"
                : selectedAccountType === "credit" || selectedAccountType === "loan"
                ? "Total Debt Balance"
                : "Total Assets Balance"}
            </div>
          </div>
        </button>

        {/* Individual Cards for this Type */}
        {displayedAccounts.map((account) => {
          const isSelected = selectedAccountId === account.id;
          const gradient = getGradient(account);
          const subtitle = getAccountSubtitle(account);

          return (
            <div
              key={account.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectAccount(account.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectAccount(account.id);
                }
              }}
              className={`flex-1 min-w-[170px] sm:min-w-[190px] h-[92px] rounded-2xl p-3 text-left relative overflow-hidden transition-all duration-200 snap-start flex flex-col justify-between cursor-pointer border ${
                isSelected
                  ? "border-white ring-2 ring-white/60 shadow-xl scale-[1.01] opacity-100"
                  : "border-white/10 opacity-75 hover:opacity-100 hover:border-white/30"
              } bg-gradient-to-br ${gradient} text-white shadow-md`}
            >
              {/* Subtle glass overlay texture */}
              <div className="absolute inset-0 bg-black/20 pointer-events-none" />

              <div className="relative z-10 h-6 flex items-center justify-between">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="text-[11px] font-bold uppercase tracking-wider text-white drop-shadow-sm truncate max-w-[105px] sm:max-w-[125px]"
                    title={getAccountDisplayName(account)}
                  >
                    {getAccountDisplayName(account)}
                  </span>
                  {onEditAccount && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditAccount(account);
                      }}
                      title={`Rename ${getAccountDisplayName(account)}`}
                      aria-label={`Rename ${getAccountDisplayName(account)}`}
                      className="p-1 rounded bg-black/30 hover:bg-black/50 text-white/80 hover:text-white transition-colors shrink-0 flex items-center justify-center shadow-sm"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
                <span className="h-5 px-1.5 rounded-md bg-black/30 backdrop-blur-sm flex items-center text-[10px] font-mono font-semibold text-white/90 shrink-0">
                  {account.mask ? `••${account.mask}` : account.type.slice(0, 4).toUpperCase()}
                </span>
              </div>

              <div className="relative z-10 space-y-0.5">
                <div className="text-lg sm:text-xl font-black tracking-tight text-white drop-shadow-sm leading-tight">
                  {formatCurrency(account.current_balance)}
                </div>
                <div className="text-[10px] text-white/80 font-medium truncate drop-shadow-sm">
                  {subtitle}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
