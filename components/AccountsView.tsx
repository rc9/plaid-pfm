"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Account, FinancialStats, Transaction } from "@/lib/db/types";
import { formatCurrency } from "@/lib/format";
import {
  getAccountDisplayName,
  calculateCreditUtilization,
  computeAccountCategorySummaries,
  TransactionFocusContext,
} from "@/lib/dashboard-helpers";
import { AccountTypeFilter } from "./AccountCards";
import { TransactionsLedger } from "./TransactionsLedger";
import { PlaidLinkButton } from "./PlaidLinkButton";
import { TabHeader } from "./TabHeader";
import { EditAccountModal } from "./EditAccountModal";
import { SlidingToggle } from "./SlidingToggle";
import {
  Wallet,
  CreditCard,
  TrendingUp,
  Home,
  Car,
  GraduationCap,
  Layers,
  Search,
  BarChart3,
  ArrowUpRight,
  CheckCircle2,
  DollarSign,
  Pencil,
  X,
  ArrowUpDown,
} from "lucide-react";

interface AccountsViewProps {
  accounts: Account[];
  stats: FinancialStats | null;
  loadingAccounts: boolean;
  loadingStats: boolean;
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  selectedAccountIds?: string[];
  onSelectAccounts?: (accountIds: string[]) => void;
  selectedAccountType: AccountTypeFilter;
  onSelectAccountType: (type: AccountTypeFilter) => void;
  transactions: Transaction[];
  totalTransactions: number;
  loadingTransactions: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  categoryFilter: string;
  onCategoryChange: (cat: string) => void;
  typeFilter: "all" | "expense" | "income";
  onTypeFilterChange: (type: "all" | "expense" | "income") => void;
  sortBy: "date" | "amount" | "name";
  sortOrder: "asc" | "desc";
  onSortChange: (by: "date" | "amount" | "name", order: "asc" | "desc") => void;
  categories: string[];
  focusContext?: TransactionFocusContext;
  onClearFocus?: () => void;
  onNavigateToBreakdown: (accountId?: string) => void;
  onRefresh: () => void;
  onUpdateAccountName?: (accountId: string, newName: string) => Promise<Account | void>;
}

export function AccountsView({
  accounts,
  stats: _stats,
  loadingAccounts,
  loadingStats: _loadingStats,
  selectedAccountId,
  onSelectAccount,
  selectedAccountIds = [],
  onSelectAccounts,
  selectedAccountType,
  onSelectAccountType,
  transactions,
  totalTransactions,
  loadingTransactions,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryChange,
  typeFilter,
  onTypeFilterChange,
  sortBy,
  sortOrder,
  onSortChange,
  categories,
  focusContext,
  onClearFocus,
  onNavigateToBreakdown,
  onRefresh,
  onUpdateAccountName,
}: AccountsViewProps) {
  const [accountSearch, setAccountSearch] = useState("");
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [mobileView, setMobileView] = useState<"accounts" | "transactions">("accounts");

  // If navigated here with a focus context (e.g. from Cashflow Breakdown or Benefits), show transactions on mobile
  useEffect(() => {
    if (focusContext) {
      setMobileView("transactions");
    }
  }, [focusContext]);

  const activeAccountIds = useMemo(() => {
    if (selectedAccountIds.length > 0) return selectedAccountIds;
    if (selectedAccountId && selectedAccountId !== "all") return [selectedAccountId];
    return [];
  }, [selectedAccountIds, selectedAccountId]);

  const scrollToTransactions = () => {
    if (typeof window === "undefined") return;
    requestAnimationFrame(() => {
      document
        .getElementById("transactions-ledger-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleAccountCardClick = (accountId: string) => {
    if (onSelectAccounts) {
      onSelectAccounts([accountId]);
    } else {
      onSelectAccount(accountId);
    }
    if (typeof window !== "undefined" && window.innerWidth < 640) {
      setMobileView("transactions");
    }
    scrollToTransactions();
  };

  const handleClearAccountFilter = () => {
    if (onSelectAccounts) {
      onSelectAccounts([]);
    } else {
      onSelectAccount("all");
    }
  };

  // Grouped accounts
  const depositoryAccounts = useMemo(() => accounts.filter((a) => a.type === "depository"), [accounts]);
  const investmentAccounts = useMemo(() => accounts.filter((a) => a.type === "investment"), [accounts]);
  const creditAccounts = useMemo(() => accounts.filter((a) => a.type === "credit"), [accounts]);
  const loanAccounts = useMemo(() => accounts.filter((a) => a.type === "loan"), [accounts]);

  // Cached per-category and overall account summaries
  const categorySummaries = useMemo(() => computeAccountCategorySummaries(accounts), [accounts]);
  const activeSummary = categorySummaries[selectedAccountType];

  // Aggregate sums
  const liquidCash = categorySummaries.depository.total;
  const totalInvestments = categorySummaries.investment.total;
  const totalCreditDebt = categorySummaries.credit.total;
  const totalLoanDebt = categorySummaries.loan.total;

  const totalAssets = liquidCash + totalInvestments;
  const totalLiabilities = totalCreditDebt + totalLoanDebt;
  const netWorth = categorySummaries.all.total;

  // Filter accounts by search query and tab
  const filteredAccounts = useMemo(() => {
    return accounts.filter((a) => {
      // Type match
      if (selectedAccountType !== "all" && a.type !== selectedAccountType) {
        return false;
      }
      // Search match
      if (accountSearch.trim()) {
        const q = accountSearch.toLowerCase().trim();
        const nameMatch =
          getAccountDisplayName(a).toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q);
        const maskMatch = a.mask ? a.mask.includes(q) : false;
        const typeMatch = (a.subtype || a.type).toLowerCase().includes(q);
        return nameMatch || maskMatch || typeMatch;
      }
      return true;
    });
  }, [accounts, selectedAccountType, accountSearch]);

  const selectedAccount = useMemo(
    () =>
      activeAccountIds.length === 1
        ? accounts.find((a) => a.id === activeAccountIds[0])
        : undefined,
    [accounts, activeAccountIds]
  );

  const selectedAccountsList = useMemo(
    () => accounts.filter((a) => activeAccountIds.includes(a.id)),
    [accounts, activeAccountIds]
  );

  const tabs: {
    id: AccountTypeFilter;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
    total: number;
  }[] = [
    { id: "all", label: "All Accounts", count: accounts.length, icon: Layers, total: totalAssets - totalLiabilities },
    { id: "depository", label: "Cash & Checking", count: depositoryAccounts.length, icon: Wallet, total: liquidCash },
    { id: "investment", label: "Investments", count: investmentAccounts.length, icon: TrendingUp, total: totalInvestments },
    { id: "credit", label: "Credit Cards", count: creditAccounts.length, icon: CreditCard, total: totalCreditDebt },
    { id: "loan", label: "Loans & Mortgages", count: loanAccounts.length, icon: Home, total: totalLoanDebt },
  ];

  const ActiveCategoryIcon = tabs.find((t) => t.id === selectedAccountType)?.icon ?? Layers;

  const getAccountGradient = (a: Account) => {
    if (a.color_gradient) return a.color_gradient;
    const type = (a.type || "").toLowerCase();
    const subtype = (a.subtype || "").toLowerCase();

    if (type === "depository") return "from-emerald-500/20 via-teal-500/10 to-transparent border-emerald-500/30";
    if (type === "investment") return "from-blue-500/20 via-indigo-500/10 to-transparent border-blue-500/30";
    if (type === "loan") {
      if (subtype.includes("mortgage")) return "from-rose-500/20 via-red-500/10 to-transparent border-rose-500/30";
      return "from-amber-500/20 via-orange-500/10 to-transparent border-amber-500/30";
    }
    return "from-cyan-500/20 via-teal-500/10 to-transparent border-cyan-500/30";
  };

  const getAccountIcon = (a: Account) => {
    const type = (a.type || "").toLowerCase();
    const subtype = (a.subtype || "").toLowerCase();

    if (type === "depository") return <Wallet className="w-4 h-4 text-emerald-400" />;
    if (type === "investment") return <TrendingUp className="w-4 h-4 text-blue-400" />;
    if (type === "credit") return <CreditCard className="w-4 h-4 text-rose-400" />;
    if (type === "loan") {
      const accName = getAccountDisplayName(a).toLowerCase();
      if (subtype.includes("auto") || accName.includes("auto")) {
        return <Car className="w-4 h-4 text-amber-400" />;
      }
      if (subtype.includes("student") || accName.includes("student")) {
        return <GraduationCap className="w-4 h-4 text-amber-400" />;
      }
      return <Home className="w-4 h-4 text-amber-400" />;
    }
    return <Wallet className="w-4 h-4 text-slate-400" />;
  };

  const getSubtypeLabel = (a: Account) => {
    const type = (a.type || "").toLowerCase();
    const subtype = (a.subtype || "").toLowerCase();

    if (type === "credit") return "Credit Card";
    if (type === "loan") {
      const accName = getAccountDisplayName(a).toLowerCase();
      if (subtype.includes("mortgage") || accName.includes("mortgage")) return "30-Yr Fixed Mortgage";
      if (subtype.includes("student")) return "Student Loan";
      if (subtype.includes("auto")) return "Auto Loan";
      return "Fixed Debt Loan";
    }
    if (type === "investment") {
      if (subtype.includes("401k")) return "Retirement 401(k)";
      if (subtype.includes("crypto")) return "Crypto Asset";
      if (subtype.includes("brokerage")) return "Taxable Brokerage";
      return "Investment Portfolio";
    }
    if (type === "depository") {
      if (subtype.includes("savings")) return "High-Yield Savings";
      return "Checking Account";
    }
    return a.subtype || "Bank Account";
  };

  return (
    <div className="space-y-6">
      {/* 1. Header & Top Action Ribbon */}
      <TabHeader
        title="Accounts & Balances"
        icon={Wallet}
        description="Track multi-asset balances, credit limits, and drill down into transactions and cashflow."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 border border-cyan-400/30 text-cyan-300">
            {accounts.length} connected
          </span>
        }
        actions={<PlaidLinkButton onSuccess={onRefresh} />}
      />

      {/* Mobile-only View Switcher: Accounts OR Transactions */}
      <div className="sm:hidden">
        <SlidingToggle<"accounts" | "transactions">
          value={mobileView}
          onChange={setMobileView}
          options={[
            { id: "accounts", label: "Accounts", icon: Wallet, count: accounts.length },
            { id: "transactions", label: "Transactions", icon: ArrowUpDown, count: totalTransactions },
          ]}
          fullWidth={true}
          shape="rounded"
          size="md"
          activeColor="cyan"
          aria-label="Accounts screen view"
        />
      </div>

      {/* Accounts Section (hidden on mobile when viewing Transactions) */}
      <div className={mobileView === "accounts" ? "space-y-6" : "hidden sm:block sm:space-y-6"}>
      {/* 2. Global Wealth & Balance Sheet Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl p-4 border border-cyan-500/20 bg-gradient-to-br from-cyan-500/10 via-transparent to-transparent">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1.5">
            <span>Net Worth</span>
            <DollarSign className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-cyan-300">
            {loadingAccounts ? "..." : formatCurrency(netWorth)}
          </div>
          <div className="text-[11px] text-cyan-400/70 mt-1">Assets minus debt</div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-emerald-500/20 bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1.5">
            <span>Liquid Cash</span>
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-emerald-300">
            {loadingAccounts ? "..." : formatCurrency(liquidCash)}
          </div>
          <div className="text-[11px] text-emerald-400/70 mt-1">{depositoryAccounts.length} cash accounts</div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-blue-500/20 bg-gradient-to-br from-blue-500/10 via-transparent to-transparent">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1.5">
            <span>Investments</span>
            <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-blue-300">
            {loadingAccounts ? "..." : formatCurrency(totalInvestments)}
          </div>
          <div className="text-[11px] text-blue-400/70 mt-1">{investmentAccounts.length} portfolios</div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-rose-500/20 bg-gradient-to-br from-rose-500/10 via-transparent to-transparent">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1.5">
            <span>Total Debt</span>
            <CreditCard className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-rose-300">
            {loadingAccounts ? "..." : formatCurrency(totalLiabilities)}
          </div>
          <div className="text-[11px] text-rose-400/70 mt-1">{creditAccounts.length + loanAccounts.length} liabilities</div>
        </div>
      </div>

      {/* 3. Pillar Filter Bar & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Pillar Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {tabs.map((tab) => {
            if (tab.count === 0 && tab.id !== "all") return null;
            const isActive = selectedAccountType === tab.id;
            const Icon = tab.icon;

            return (
              <button
                key={tab.id}
                onClick={() => {
                  onSelectAccountType(tab.id);
                  onSelectAccount("all");
                }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                  isActive
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                    : "bg-white/[0.04] text-white/60 border border-white/5 hover:text-white hover:bg-white/[0.08]"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? "text-cyan-300" : "text-white/40"}`} />
                <span>{tab.label}</span>
                <span
                  className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                    isActive ? "bg-cyan-500/30 text-cyan-200" : "bg-white/5 text-white/40"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quick Search Input */}
        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search accounts or mask..."
            value={accountSearch}
            onChange={(e) => setAccountSearch(e.target.value)}
            className="w-full bg-[#15182b] border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400 transition-all"
          />
          {accountSearch && (
            <button
              onClick={() => setAccountSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* 4. Connected Account Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* "All Accounts" / Selected Category Selector Card */}
        <div
          onClick={handleClearAccountFilter}
          className={`glass-card rounded-2xl p-4 border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
            activeAccountIds.length === 0
              ? "border-cyan-400/80 bg-gradient-to-br from-cyan-500/15 via-[#161B33] to-[#0E1224] ring-2 ring-cyan-400/30 shadow-lg shadow-cyan-500/10"
              : "border-white/10 bg-[#13182C]/70 hover:border-white/20 hover:bg-[#13182C]"
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center">
                  <ActiveCategoryIcon className="w-4 h-4 text-cyan-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{activeSummary.title}</h3>
                  <p className="text-[11px] text-slate-400">{activeSummary.subtitle}</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-mono text-white/80">
                {activeSummary.count} Total
              </span>
            </div>

            <div className="mt-3">
              <div className="text-2xl font-black tracking-tight text-white">
                {formatCurrency(activeSummary.total)}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {activeSummary.description}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
            <span className="text-[11px] font-medium text-cyan-300 flex items-center gap-1">
              {activeAccountIds.length === 0 ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{activeSummary.viewingLabel}</span>
                </>
              ) : (
                <span>Click to view all</span>
              )}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNavigateToBreakdown("all");
              }}
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-cyan-300 transition-colors"
            >
              <span>Cashflow Breakdown</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Individual Account Cards */}
        {filteredAccounts.map((account) => {
          const isSelected = activeAccountIds.includes(account.id);
          const gradientClass = getAccountGradient(account);
          const subtypeLabel = getSubtypeLabel(account);
          const isCredit = account.type === "credit";
          const isLoan = account.type === "loan";
          const utilization = calculateCreditUtilization(account);

          return (
            <div
              key={account.id}
              onClick={() => handleAccountCardClick(account.id)}
              className={`glass-card rounded-2xl p-4 border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                isSelected
                  ? "border-cyan-400 ring-2 ring-cyan-400/40 shadow-xl shadow-cyan-500/10 bg-[#161B33]"
                  : "border-white/10 hover:border-white/20 bg-[#13182C]/70 hover:bg-[#13182C]"
              }`}
            >
              {/* Subtle top gradient accent */}
              <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${gradientClass}`} />

              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                      {getAccountIcon(account)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3
                          className="text-sm font-bold text-white truncate max-w-[130px] sm:max-w-[180px]"
                          title={getAccountDisplayName(account)}
                        >
                          {getAccountDisplayName(account)}
                        </h3>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingAccount(account);
                          }}
                          title="Rename account"
                          aria-label={`Rename ${getAccountDisplayName(account)}`}
                          className="p-1 rounded-md text-slate-400 hover:text-cyan-400 hover:bg-white/10 transition-colors shrink-0"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                        <span>{subtypeLabel}</span>
                        {account.mask && <span>•</span>}
                        {account.mask && <span className="font-mono">•••• {account.mask}</span>}
                      </p>
                    </div>
                  </div>

                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-white/10 text-white/80 shrink-0">
                    {account.subtype || account.type}
                  </span>
                </div>

                <div className="mt-3">
                  <div className="text-2xl font-black tracking-tight text-white">
                    {formatCurrency(account.current_balance)}
                  </div>

                  {/* Secondary Metrics */}
                  {isCredit && (
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Limit: {account.limit_amount ? formatCurrency(account.limit_amount) : "No preset limit"}</span>
                        {utilization !== null && (
                          <span className={utilization > 50 ? "text-amber-400" : "text-emerald-400"}>
                            {utilization}% used
                          </span>
                        )}
                      </div>
                      {utilization !== null && (
                        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              utilization > 75
                                ? "bg-rose-500"
                                : utilization > 40
                                ? "bg-amber-400"
                                : "bg-emerald-400"
                            }`}
                            style={{ width: `${utilization}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {account.type === "depository" && (
                    <div className="mt-1 text-[11px] text-slate-400">
                      {account.available_balance !== null && account.available_balance !== undefined
                        ? `Available: ${formatCurrency(account.available_balance)}`
                        : "Verified depository account"}
                    </div>
                  )}

                  {isLoan && (
                    <div className="mt-1 text-[11px] text-amber-300/80">
                      Fixed rate liability • Principal remaining
                    </div>
                  )}

                  {account.type === "investment" && (
                    <div className="mt-1 text-[11px] text-blue-300/80">
                      Long-term investment portfolio
                    </div>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-cyan-300 flex items-center gap-1">
                  {isSelected ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Selected</span>
                    </>
                  ) : (
                    <span>Filter Ledger</span>
                  )}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigateToBreakdown(account.id);
                  }}
                  className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-cyan-300 transition-colors"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Breakdown</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredAccounts.length === 0 && (
        <div className="glass-card rounded-2xl p-8 text-center border border-white/10">
          <p className="text-sm text-slate-400">No accounts match your current search or filter.</p>
          <button
            onClick={() => {
              setAccountSearch("");
              onSelectAccountType("all");
            }}
            className="mt-3 px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-300 text-xs font-semibold hover:bg-cyan-500/30 transition-all"
          >
            Reset Filters
          </button>
        </div>
      )}
      </div>

      {/* 5. Scoped Transactions Ledger for Accounts Page */}
      <div
        id="transactions-ledger-section"
        className={
          mobileView === "transactions"
            ? "pt-2 sm:border-t sm:border-white/10 scroll-mt-6"
            : "hidden sm:block pt-2 border-t border-white/10 scroll-mt-6"
        }
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-white">
                {selectedAccount
                  ? `Transactions: ${getAccountDisplayName(selectedAccount)}`
                  : activeAccountIds.length > 1
                  ? `Transactions: ${activeAccountIds.length} Accounts`
                  : "All Account Transactions"}
              </h2>
              {activeAccountIds.length > 0 && (
                <button
                  onClick={handleClearAccountFilter}
                  className="px-2 py-0.5 rounded-md bg-white/10 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Clear account filter</span>
                </button>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedAccount
                ? `Showing activity scoped to ${getAccountDisplayName(selectedAccount)} (${selectedAccount.mask ? `•••• ${selectedAccount.mask}` : selectedAccount.type})`
                : activeAccountIds.length > 1
                ? `Showing activity scoped to ${selectedAccountsList.map((a) => getAccountDisplayName(a)).join(", ")}`
                : "Showing combined transaction history across all connected accounts."}
            </p>
          </div>

          {selectedAccount && (
            <button
              onClick={() => onNavigateToBreakdown(selectedAccount.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-xs font-semibold hover:bg-cyan-500/25 transition-all self-start sm:self-auto cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>View {getAccountDisplayName(selectedAccount)} Breakdown</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <TransactionsLedger
          transactions={transactions}
          total={totalTransactions}
          loading={loadingTransactions}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          categoryFilter={categoryFilter}
          onCategoryChange={onCategoryChange}
          typeFilter={typeFilter}
          onTypeFilterChange={onTypeFilterChange}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={onSortChange}
          categories={categories}
          accounts={accounts}
          selectedAccountIds={activeAccountIds}
          onAccountIdsChange={
            onSelectAccounts ??
            ((ids) => onSelectAccount(ids.length === 1 ? ids[0] : "all"))
          }
          focusContext={focusContext}
          onClearFocus={onClearFocus}
        />
      </div>

      <EditAccountModal
        isOpen={Boolean(editingAccount)}
        onClose={() => setEditingAccount(null)}
        account={editingAccount}
        onConfirm={async (account, newName) => {
          if (onUpdateAccountName) {
            await onUpdateAccountName(account.id, newName);
          }
          onRefresh();
        }}
      />
    </div>
  );
}
