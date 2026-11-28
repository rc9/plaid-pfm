"use client";

import React, { useState, useRef, useEffect, useId } from "react";
import { Account, Transaction } from "@/lib/db/types";
import {
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  Utensils,
  Plane,
  ShoppingBag,
  Laptop,
  Car,
  Film,
  Dumbbell,
  DollarSign,
  CreditCard,
  Clock,
  X,
  Home,
  TrendingUp,
  PiggyBank,
  Landmark,
  Wallet,
  ChevronDown,
  Check,
  type LucideIcon,
} from "lucide-react";
import { getCategoryMeta } from "@/lib/categories";
import { formatCurrency as formatSharedCurrency } from "@/lib/format";
import { TransactionFocusContext, getAccountDisplayName } from "@/lib/dashboard-helpers";

const CATEGORY_STYLES: Record<string, { icon: LucideIcon; color: string; bg: string }> = {
  food: { icon: Utensils, color: "text-amber-400", bg: "bg-amber-500/15" },
  travel: { icon: Plane, color: "text-sky-400", bg: "bg-sky-500/15" },
  shopping: { icon: ShoppingBag, color: "text-rose-400", bg: "bg-rose-500/15" },
  tech: { icon: Laptop, color: "text-cyan-400", bg: "bg-cyan-500/15" },
  transport: { icon: Car, color: "text-orange-400", bg: "bg-orange-500/15" },
  entertainment: { icon: Film, color: "text-purple-400", bg: "bg-purple-500/15" },
  health: { icon: Dumbbell, color: "text-emerald-400", bg: "bg-emerald-500/15" },
  housing: { icon: Home, color: "text-rose-400", bg: "bg-rose-500/15" },
  loan: { icon: Landmark, color: "text-amber-400", bg: "bg-amber-500/15" },
  investment: { icon: TrendingUp, color: "text-violet-400", bg: "bg-violet-500/15" },
  savings: { icon: PiggyBank, color: "text-emerald-400", bg: "bg-emerald-500/15" },
  income: { icon: DollarSign, color: "text-emerald-300", bg: "bg-emerald-400/20" },
  general: { icon: CreditCard, color: "text-indigo-400", bg: "bg-indigo-500/15" },
};

interface TransactionsLedgerProps {
  transactions: Transaction[];
  total: number;
  loading: boolean;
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
  accounts?: Account[];
  selectedAccountIds?: string[];
  onAccountIdsChange?: (accountIds: string[]) => void;
  focusContext?: TransactionFocusContext;
  onClearFocus?: () => void;
}

export function TransactionsLedger({
  transactions,
  total,
  loading,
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
  accounts,
  selectedAccountIds = [],
  onAccountIdsChange,
  focusContext,
  onClearFocus,
}: TransactionsLedgerProps) {
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false);
  const accountDropdownRef = useRef<HTMLDivElement>(null);
  const accountMenuId = useId();

  // Sliding pill indicator state and refs
  const [pillStyle, setPillStyle] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
  }>({
    left: 4,
    top: 4,
    width: 44,
    height: 28,
    ready: false,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const allBtnRef = useRef<HTMLButtonElement>(null);
  const expenseBtnRef = useRef<HTMLButtonElement>(null);
  const incomeBtnRef = useRef<HTMLButtonElement>(null);

  // Measure active button relative to container for exact centering and dimension match
  useEffect(() => {
    const updatePill = () => {
      let target = allBtnRef.current;
      if (typeFilter === "expense") target = expenseBtnRef.current;
      if (typeFilter === "income") target = incomeBtnRef.current;
      const container = containerRef.current;

      if (target && container) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        setPillStyle({
          left: targetRect.left - containerRect.left,
          top: targetRect.top - containerRect.top,
          width: targetRect.width,
          height: targetRect.height,
          ready: true,
        });
      }
    };

    updatePill();
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [typeFilter]);

  const getCategoryIcon = (iconOrCat: string | null, category?: string | null) => {
    if (iconOrCat && CATEGORY_STYLES[iconOrCat.toLowerCase()]) {
      return CATEGORY_STYLES[iconOrCat.toLowerCase()];
    }
    const meta = getCategoryMeta(category || iconOrCat);
    return CATEGORY_STYLES[meta.icon] || CATEGORY_STYLES.general;
  };

  const formatCurrency = (amount: number) => {
    return formatSharedCurrency(amount, { decimals: 2, absolute: true });
  };

  const formatDate = (dateStr: string) => {
    try {
      const parts = dateStr.split("-");
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
        return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  const hasActiveFilters =
    searchQuery !== "" ||
    categoryFilter !== "all" ||
    typeFilter !== "all" ||
    selectedAccountIds.length > 0 ||
    Boolean(focusContext);

  const clearFilters = () => {
    onSearchChange("");
    onCategoryChange("all");
    onTypeFilterChange("all");
    onAccountIdsChange?.([]);
    onClearFocus?.();
  };

  useEffect(() => {
    if (!isAccountDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        accountDropdownRef.current &&
        !accountDropdownRef.current.contains(e.target as Node)
      ) {
        setIsAccountDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsAccountDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAccountDropdownOpen]);

  const toggleAccountId = (accountId: string) => {
    if (!onAccountIdsChange) return;
    if (selectedAccountIds.includes(accountId)) {
      onAccountIdsChange(selectedAccountIds.filter((id) => id !== accountId));
    } else {
      onAccountIdsChange([...selectedAccountIds, accountId]);
    }
  };

  const getAccountFilterLabel = () => {
    if (selectedAccountIds.length === 0) return "All Accounts";
    if (selectedAccountIds.length === 1 && accounts) {
      const acc = accounts.find((a) => a.id === selectedAccountIds[0]);
      return acc ? getAccountDisplayName(acc) : "1 Account";
    }
    return `${selectedAccountIds.length} Accounts`;
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Search / Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-white tracking-tight">Transactions</h2>
          <span className="min-w-[28px] text-center px-2 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-cyan-300 transition-all duration-200">
            {total}
          </span>
        </div>

        {/* Filter Controls Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Bar */}
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search merchant, category..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-2xl glass-input text-white placeholder-white/40 focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Sliding Type Selector Pill (All / Money Spent / Money In) */}
          <div ref={containerRef} className="relative flex items-center rounded-2xl bg-[#11162B] p-1 border border-white/10 text-xs">
            {/* Sliding Background Indicator */}
            <div
              className={`absolute rounded-xl shadow-md pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                pillStyle.ready ? "opacity-100" : "opacity-0"
              }`}
              style={{
                left: `${pillStyle.left}px`,
                top: `${pillStyle.top}px`,
                width: `${pillStyle.width}px`,
                height: `${pillStyle.height}px`,
                backgroundColor:
                  typeFilter === "expense"
                    ? "rgba(244, 63, 94, 0.22)"
                    : typeFilter === "income"
                    ? "rgba(16, 185, 129, 0.22)"
                    : "rgba(255, 255, 255, 0.16)",
                borderColor:
                  typeFilter === "expense"
                    ? "rgba(244, 63, 94, 0.4)"
                    : typeFilter === "income"
                    ? "rgba(16, 185, 129, 0.4)"
                    : "rgba(255, 255, 255, 0.25)",
                borderWidth: "1px",
              }}
            />

            <button
              ref={allBtnRef}
              onClick={() => onTypeFilterChange("all")}
              className={`relative z-10 px-3 py-1.5 rounded-xl font-medium transition-colors duration-200 cursor-pointer ${
                typeFilter === "all" ? "text-white font-semibold" : "text-white/60 hover:text-white"
              }`}
            >
              All
            </button>
            <button
              ref={expenseBtnRef}
              onClick={() => onTypeFilterChange("expense")}
              className={`relative z-10 px-3 py-1.5 rounded-xl font-medium transition-colors duration-200 cursor-pointer ${
                typeFilter === "expense" ? "text-rose-200 font-semibold" : "text-white/60 hover:text-white"
              }`}
            >
              Money Spent
            </button>
            <button
              ref={incomeBtnRef}
              onClick={() => onTypeFilterChange("income")}
              className={`relative z-10 px-3 py-1.5 rounded-xl font-medium transition-colors duration-200 cursor-pointer ${
                typeFilter === "income" ? "text-emerald-200 font-semibold" : "text-white/60 hover:text-white"
              }`}
            >
              Money In
            </button>
          </div>

          {/* Accounts Multi-Select Dropdown */}
          {accounts && accounts.length > 0 && onAccountIdsChange && (
            <div ref={accountDropdownRef} className="relative">
              <button
                type="button"
                aria-expanded={isAccountDropdownOpen}
                aria-controls={accountMenuId}
                onClick={() => setIsAccountDropdownOpen((prev) => !prev)}
                className={`flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-2xl border transition-all cursor-pointer min-w-[140px] max-w-[190px] ${
                  selectedAccountIds.length > 0
                    ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-200 font-semibold"
                    : "glass-input text-white/90 border-white/10 hover:border-white/20"
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Wallet className={`w-3.5 h-3.5 shrink-0 ${selectedAccountIds.length > 0 ? "text-cyan-300" : "text-white/40"}`} />
                  <span className="truncate">{getAccountFilterLabel()}</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 text-white/40 transition-transform duration-150 ${
                    isAccountDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isAccountDropdownOpen && (
                <div
                  id={accountMenuId}
                  role="group"
                  aria-label="Filter transactions by accounts"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-64 rounded-2xl bg-[#11162B] border border-white/15 shadow-2xl shadow-black/60 z-30 p-2 space-y-1"
                >
                  <div className="flex items-center justify-between px-2 py-1 border-b border-white/10">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                      Filter by Account
                    </span>
                    {selectedAccountIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onAccountIdsChange([])}
                        className="text-[11px] text-cyan-300 hover:text-cyan-200 font-medium cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onAccountIdsChange([])}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                      selectedAccountIds.length === 0
                        ? "bg-cyan-500/15 text-cyan-200 font-semibold"
                        : "text-white/75 hover:bg-white/5"
                    }`}
                  >
                    <span>All Accounts</span>
                    {selectedAccountIds.length === 0 && <Check className="w-3.5 h-3.5 text-cyan-300" />}
                  </button>

                  <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
                    {accounts.map((acc) => {
                      const isChecked = selectedAccountIds.includes(acc.id);
                      const displayName = getAccountDisplayName(acc);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => toggleAccountId(acc.id)}
                          aria-pressed={isChecked}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                            isChecked
                              ? "bg-cyan-500/15 text-white font-medium"
                              : "text-white/75 hover:bg-white/5"
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              isChecked
                                ? "bg-cyan-500 border-cyan-400 text-[#0B0F1E]"
                                : "border-white/25 bg-white/5"
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block truncate">{displayName}</span>
                            {acc.mask && (
                              <span className="block text-[10px] font-mono text-white/45">
                                ••{acc.mask}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Category Dropdown */}
          <div className="relative w-[145px] sm:w-[160px]">
            <select
              value={categoryFilter}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="w-full appearance-none pl-3.5 pr-8 py-2 text-xs rounded-2xl glass-input text-white/90 focus:outline-none cursor-pointer truncate"
            >
              <option value="all" className="bg-[#11162B] text-white">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat} className="bg-[#11162B] text-white">
                  {cat}
                </option>
              ))}
            </select>
            <SlidersHorizontal className="w-3 h-3 text-white/40 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Sort Selector */}
          <div className="relative w-[135px] sm:w-[145px]">
            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => {
                const [by, ord] = e.target.value.split("-") as ["date" | "amount" | "name", "asc" | "desc"];
                onSortChange(by, ord);
              }}
              className="w-full appearance-none pl-3.5 pr-8 py-2 text-xs rounded-2xl glass-input text-white/90 focus:outline-none cursor-pointer truncate"
            >
              <option value="date-desc" className="bg-[#11162B] text-white">Date (Newest)</option>
              <option value="date-asc" className="bg-[#11162B] text-white">Date (Oldest)</option>
              <option value="amount-desc" className="bg-[#11162B] text-white">Amount (Highest)</option>
              <option value="amount-asc" className="bg-[#11162B] text-white">Amount (Lowest)</option>
            </select>
            <ArrowUpDown className="w-3 h-3 text-white/40 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Always-rendered Reset button to prevent toolbar layout shift */}
          <button
            onClick={clearFilters}
            disabled={!hasActiveFilters}
            className={`px-3.5 py-2 text-xs rounded-2xl transition-all duration-200 border ${
              hasActiveFilters
                ? "bg-white/10 hover:bg-white/15 text-white/90 border-white/15 cursor-pointer shadow-sm"
                : "bg-white/5 text-white/20 border-transparent cursor-default pointer-events-none"
            }`}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Focus Context Filter Alert Banner */}
      {focusContext && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-xs shadow-sm shadow-cyan-500/10 animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0 animate-pulse" />
            <div className="truncate">
              <span className="font-semibold text-cyan-300">
                Filtered by {focusContext.type === "benefit" ? "Benefit" : "Cashflow"}:
              </span>{" "}
              <span className="text-white font-medium">{focusContext.title}</span>
              {focusContext.subtitle && (
                <span className="text-white/60 ml-1.5">({focusContext.subtitle})</span>
              )}
            </div>
          </div>
          {onClearFocus && (
            <button
              onClick={onClearFocus}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-all text-[11px] font-medium shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear filter</span>
            </button>
          )}
        </div>
      )}

      {/* Transactions List with Smooth Fade Transition (No Skeletons Destroying Layout) */}
      <div
        className={`min-h-[280px] space-y-2 transition-opacity duration-300 ease-out ${
          loading ? "opacity-35 pointer-events-none" : "opacity-100"
        }`}
      >
        {transactions.length === 0 ? (
          <div className="rounded-3xl glass-card p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center mx-auto text-white/40">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-white">No transactions found</h3>
            <p className="text-xs text-white/50 max-w-sm mx-auto">
              {hasActiveFilters
                ? "Try clearing some filters or search keywords to see all transactions."
                : "No transactions have been recorded yet. Click 'Seed Demo' or 'Link Credit Card' to add some."}
            </p>
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="mt-2 px-4 py-2 rounded-2xl bg-cyan-500/20 text-cyan-300 text-xs font-medium hover:bg-cyan-500/30 transition-all cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          transactions.map((tx) => {
            const { icon: Icon, color, bg } = getCategoryIcon(tx.icon || null, tx.category);
            const isExpense = tx.amount > 0;
            const isSelected = selectedTx?.id === tx.id;

            return (
              <div
                key={tx.id}
                onClick={() => setSelectedTx(isSelected ? null : tx)}
                className={`group rounded-2xl p-4 glass-card glass-card-hover cursor-pointer transition-all duration-200 flex items-center justify-between gap-4 ${
                  isSelected ? "border-cyan-500/40 bg-white/10" : ""
                }`}
              >
                {/* Left: Category Icon & Details */}
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-11 h-11 rounded-2xl ${bg} flex-shrink-0 flex items-center justify-center ${color} shadow-inner`}>
                    <Icon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white tracking-tight truncate">
                        {tx.merchant_name || tx.name}
                      </span>
                      {tx.pending && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          Pending
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-xs text-white/50">
                      <span className="text-white/80 font-medium">{tx.category || "General"}</span>
                      {tx.account_name && (
                        <>
                          <span>•</span>
                          <span className="truncate max-w-[140px] text-white/60">
                            {tx.account_name} {tx.account_mask ? `(••${tx.account_mask})` : ""}
                          </span>
                        </>
                      )}
                      <span>•</span>
                      <span>{formatDate(tx.date)}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Status */}
                <div className="text-right flex-shrink-0">
                  <div
                    className={`text-base font-bold tracking-tight ${
                      isExpense ? "text-white" : "text-emerald-400 font-extrabold"
                    }`}
                  >
                    {isExpense ? "-" : "+"}
                    {formatCurrency(tx.amount)}
                  </div>
                  <div className="text-[11px] text-white/40 mt-0.5">
                    {isExpense ? "Spent" : "Received"}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Slide-in Detail Modal for Selected Transaction */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="relative w-full max-w-md rounded-3xl glass-card p-6 border border-white/20 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Transaction Details
              </span>
              <button
                onClick={() => setSelectedTx(null)}
                className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold text-white">
                {selectedTx.merchant_name || selectedTx.name}
              </h3>
              <p className="text-xs text-white/50">{selectedTx.name}</p>
            </div>

            <div className="p-4 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-between">
              <span className="text-xs text-white/60">Total Amount</span>
              <span
                className={`text-2xl font-black ${
                  selectedTx.amount > 0 ? "text-white" : "text-emerald-400"
                }`}
              >
                {selectedTx.amount > 0 ? "-" : "+"}
                {formatCurrency(selectedTx.amount)}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-white/5">
                <span className="text-white/50">Date</span>
                <span className="font-medium text-white">{formatDate(selectedTx.date)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/5">
                <span className="text-white/50">Category</span>
                <span className="font-medium text-white">{selectedTx.category || "None"}</span>
              </div>
              {selectedTx.category_detailed && (
                <div className="flex justify-between py-1.5 border-b border-white/5">
                  <span className="text-white/50">Detailed Category</span>
                  <span className="font-medium text-white">{selectedTx.category_detailed}</span>
                </div>
              )}
              <div className="flex justify-between py-1.5 border-b border-white/5">
                <span className="text-white/50">Account</span>
                <span className="font-medium text-white">{selectedTx.account_name || "Card"}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/5">
                <span className="text-white/50">Status</span>
                <span className="font-medium text-white">
                  {selectedTx.pending ? "Pending Authorization" : "Settled"}
                </span>
              </div>
              {selectedTx.payment_channel && (
                <div className="flex justify-between py-1.5 border-b border-white/5">
                  <span className="text-white/50">Payment Channel</span>
                  <span className="font-medium text-white capitalize">{selectedTx.payment_channel}</span>
                </div>
              )}
            </div>

            <button
              onClick={() => setSelectedTx(null)}
              className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-all cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
