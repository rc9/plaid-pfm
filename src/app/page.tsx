"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Header } from "@/components/Header";
import { NetWorthHero } from "@/components/NetWorthHero";
import { AccountCards, AccountTypeFilter } from "@/components/AccountCards";
import { OverviewMetrics } from "@/components/OverviewMetrics";
import { TransactionsLedger } from "@/components/TransactionsLedger";
import { CashflowBreakdown } from "@/components/CashflowBreakdown";
import { BenefitsView } from "@/components/BenefitsView";
import { AccountsView } from "@/components/AccountsView";
import { ProfileView } from "@/components/ProfileView";
import { BottomNav, NavTab } from "@/components/BottomNav";
import { Account, Transaction, FinancialStats } from "@/lib/db/types";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";
import { useAuth } from "@/context/AuthContext";
import { AuthDialog } from "@/components/AuthDialog";
import { Fingerprint, LayoutDashboard, BarChart3, Sparkles, Wallet } from "lucide-react";

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [totalTransactions, setTotalTransactions] = useState(0);
  const [stats, setStats] = useState<FinancialStats | null>(null);

  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [isOffline, setIsOffline] = useState(false);

  // Filter & Sort state
  const [selectedAccountType, setSelectedAccountType] = useState<AccountTypeFilter>("all");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "expense" | "income">("all");
  const [sortBy, setSortBy] = useState<"date" | "amount" | "name">("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Track online/offline status
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    setIsOffline(!navigator.onLine);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleSelectAccountType = useCallback((type: AccountTypeFilter) => {
    setSelectedAccountType(type);
    setSelectedAccountId("all");
    setCategoryFilter("all");
  }, []);

  const handleSelectAccount = useCallback((accountId: string) => {
    setSelectedAccountId(accountId);
    setCategoryFilter("all");
  }, []);

  const handleResetAllFilters = useCallback(() => {
    setSelectedAccountType("all");
    setSelectedAccountId("all");
    setCategoryFilter("all");
    setTypeFilter("all");
    setSearchQuery("");
  }, []);

  // Fetch accounts (caching in IndexedDB when downloaded on phone)
  const fetchAccounts = useCallback(async () => {
    if (!user) return;
    try {
      setLoadingAccounts(true);
      const res = await fetch("/api/accounts");
      const data = await res.json();
      if (res.ok) {
        const fetchedAccounts = data.accounts || [];
        setAccounts(fetchedAccounts);
        if (isDownloadedOnPhone() && fetchedAccounts.length > 0) {
          await pwaStorage.saveAccounts(fetchedAccounts);
        }
      }
    } catch (err) {
      console.error("Failed to fetch accounts:", err);
      if (isDownloadedOnPhone()) {
        const cached = await pwaStorage.getAccounts();
        if (cached && cached.length > 0) {
          setAccounts(cached);
        }
      }
    } finally {
      setLoadingAccounts(false);
    }
  }, [user]);

  // Fetch stats (caching in IndexedDB when downloaded on phone)
  const fetchStats = useCallback(async () => {
    if (!user) return;
    const cacheKey = `stats_${selectedAccountId}_${selectedAccountType}`;
    try {
      setLoadingStats(true);
      const params = new URLSearchParams();
      if (selectedAccountId !== "all") {
        params.set("accountId", selectedAccountId);
      }
      if (selectedAccountType !== "all") {
        params.set("accountType", selectedAccountType);
      }
      const res = await fetch(`/api/stats?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setStats(data);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveStats(cacheKey, data);
        }
      }
    } catch (err) {
      console.error("Failed to fetch stats:", err);
      if (isDownloadedOnPhone()) {
        const cached = await pwaStorage.getStats(cacheKey);
        if (cached) {
          setStats(cached);
        }
      }
    } finally {
      setLoadingStats(false);
    }
  }, [user, selectedAccountId, selectedAccountType]);

  // Fetch transactions (caching in IndexedDB when downloaded on phone)
  const fetchTransactions = useCallback(async () => {
    if (!user) return;
    try {
      setLoadingTransactions(true);
      const params = new URLSearchParams();
      if (selectedAccountId !== "all") {
        params.set("accountId", selectedAccountId);
      }
      if (selectedAccountType !== "all") {
        params.set("accountType", selectedAccountType);
      }
      if (searchQuery.trim()) {
        params.set("search", searchQuery.trim());
      }
      if (categoryFilter !== "all") {
        params.set("category", categoryFilter);
      }
      if (typeFilter !== "all") {
        params.set("type", typeFilter);
      }
      params.set("sortBy", sortBy);
      params.set("sortOrder", sortOrder);
      params.set("limit", "100");

      const res = await fetch(`/api/transactions?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        const fetchedTxs = data.transactions || [];
        setTransactions(fetchedTxs);
        setTotalTransactions(data.total || 0);
        if (isDownloadedOnPhone() && fetchedTxs.length > 0) {
          await pwaStorage.saveTransactions(fetchedTxs);
        }
      }
    } catch (err) {
      console.error("Failed to fetch transactions:", err);
      if (isDownloadedOnPhone()) {
        const localResult = await pwaStorage.getTransactions({
          accountId: selectedAccountId !== "all" ? selectedAccountId : undefined,
          accountType: selectedAccountType !== "all" ? selectedAccountType : undefined,
          search: searchQuery,
          category: categoryFilter !== "all" ? categoryFilter : undefined,
          type: typeFilter !== "all" ? typeFilter : undefined,
          sortBy,
          sortOrder,
          limit: 100,
        });
        if (localResult.transactions.length > 0) {
          setTransactions(localResult.transactions);
          setTotalTransactions(localResult.total);
        }
      }
    } finally {
      setLoadingTransactions(false);
    }
  }, [user, selectedAccountId, selectedAccountType, searchQuery, categoryFilter, typeFilter, sortBy, sortOrder]);

  // Initial load / auth state changes
  useEffect(() => {
    if (authLoading) return;
    if (user) {
      fetchAccounts();
    } else {
      setAccounts([]);
      setTransactions([]);
      setTotalTransactions(0);
      setStats(null);
      setLoadingAccounts(false);
      setLoadingTransactions(false);
      setLoadingStats(false);
    }
  }, [user, authLoading, fetchAccounts]);

  // Update stats & transactions whenever account filter or user changes
  useEffect(() => {
    if (user) {
      fetchStats();
      fetchTransactions();
    }
  }, [user, fetchStats, fetchTransactions]);

  const refreshAll = useCallback(() => {
    if (user) {
      fetchAccounts();
      fetchStats();
      fetchTransactions();
    }
  }, [user, fetchAccounts, fetchStats, fetchTransactions]);

  // Extract all unique categories
  const categories = React.useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set).sort();
  }, [transactions]);

  return (
    <div className="min-h-screen bg-radial from-[#12172A] via-[#0A0D18] to-[#060810] text-[#F3F4F6]">
      {/* Background glowing ambient light blobs */}
      <div className="fixed top-0 left-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="fixed top-1/3 right-1/4 w-[500px] h-[500px] bg-pink-500/10 rounded-full blur-[140px] pointer-events-none -z-10" />
      <div className="fixed bottom-0 left-1/3 w-[600px] h-[400px] bg-purple-600/10 rounded-full blur-[150px] pointer-events-none -z-10" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-8">
        {/* Offline indicator banner when running on downloaded phone */}
        {isOffline && isDownloadedOnPhone() && (
          <div className="mt-4 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2.5 backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="font-medium">
              Offline mode &mdash; displaying locally stored data on your phone.
            </span>
          </div>
        )}

        {/* Top Header */}
        <Header onRefresh={refreshAll} onNavigateToProfile={() => setActiveTab("profile")} />

        {!user && !authLoading ? (
          <div className="relative overflow-hidden rounded-3xl glass-card p-8 sm:p-12 border border-white/10 text-center max-w-2xl mx-auto my-12 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-pink-500 p-[2px] mx-auto mb-6 shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-[#0D111F] rounded-[14px] flex items-center justify-center">
                <Fingerprint className="w-8 h-8 text-cyan-300" />
              </div>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
              Personal Wealth Management
            </h2>
            <p className="text-white/60 text-sm sm:text-base leading-relaxed mb-8 max-w-lg mx-auto">
              Securely track your multi-asset accounts, net worth, cash flow, and transactions across credit cards, investments, and loans.
            </p>
            <button
              onClick={() => setIsAuthDialogOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-pink-500 text-white font-medium text-sm shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all"
            >
              <Fingerprint className="w-4 h-4" />
              <span>Sign In with Passkey / Google</span>
            </button>
            <AuthDialog isOpen={isAuthDialogOpen} onClose={() => setIsAuthDialogOpen(false)} />
          </div>
        ) : (
          <>
            {/* View Switcher Tabs (Overview vs Breakdown vs Accounts) - Hidden on mobile to avoid 2 nav options */}
            <div className="hidden sm:flex items-center gap-2 border-b border-white/10 pb-3 mb-2 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setActiveTab("overview")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                  activeTab === "overview"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Overview Dashboard</span>
              </button>
              <button
                onClick={() => setActiveTab("breakdown")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                  activeTab === "breakdown"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                <span>Cashflow Breakdown</span>
              </button>
              <button
                onClick={() => setActiveTab("benefits")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                  activeTab === "benefits"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>Card Benefits</span>
              </button>
              <button
                onClick={() => setActiveTab("accounts")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
                  activeTab === "accounts"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Wallet className="w-4 h-4" />
                <span>Accounts & Balances</span>
              </button>
            </div>

            {activeTab === "breakdown" ? (
              <CashflowBreakdown
                userId={user?.id || ""}
                initialAccountId={selectedAccountId}
                onBackToOverview={() => setActiveTab("overview")}
                isOffline={isOffline}
              />
            ) : activeTab === "benefits" ? (
              <BenefitsView
                onBackToOverview={() => setActiveTab("overview")}
                isOffline={isOffline}
              />
            ) : activeTab === "accounts" ? (
              <AccountsView
                accounts={accounts}
                stats={stats}
                loadingAccounts={loadingAccounts || authLoading}
                loadingStats={loadingStats || authLoading}
                selectedAccountId={selectedAccountId}
                onSelectAccount={handleSelectAccount}
                selectedAccountType={selectedAccountType}
                onSelectAccountType={handleSelectAccountType}
                transactions={transactions}
                totalTransactions={totalTransactions}
                loadingTransactions={loadingTransactions || authLoading}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                categoryFilter={categoryFilter}
                onCategoryChange={setCategoryFilter}
                typeFilter={typeFilter}
                onTypeFilterChange={setTypeFilter}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={(by, order) => {
                  setSortBy(by);
                  setSortOrder(order);
                }}
                categories={categories}
                onNavigateToBreakdown={(accId) => {
                  if (accId) setSelectedAccountId(accId);
                  setActiveTab("breakdown");
                }}
                onRefresh={refreshAll}
              />
            ) : activeTab === "profile" ? (
              <ProfileView
                onRefresh={refreshAll}
                onBackToOverview={() => setActiveTab("overview")}
              />
            ) : (
              <>
                {/* 1. Global Balance Sheet & Total Net Worth (Unchanging top banner) */}
                <section>
                  <NetWorthHero stats={stats} loading={loadingStats || authLoading} />
                </section>

                {/* 2. Multi-Asset Accounts Navigation & Selection */}
                <section>
                  <AccountCards
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    onSelectAccount={handleSelectAccount}
                    selectedAccountType={selectedAccountType}
                    onSelectAccountType={handleSelectAccountType}
                    loading={loadingAccounts || authLoading}
                  />
                </section>

                {/* 3. Monthly Cashflow & Spend Activity (Contextual to selected account/type) */}
                <section>
                  <OverviewMetrics
                    stats={stats}
                    loading={loadingStats || authLoading}
                    selectedAccountId={selectedAccountId}
                    selectedAccountType={selectedAccountType}
                    onClearAccountFilter={() => handleSelectAccount("all")}
                    onResetAllFilters={handleResetAllFilters}
                  />
                </section>

                {/* Interactive Transactions Ledger */}
                <section>
                  <TransactionsLedger
                    transactions={transactions}
                    total={totalTransactions}
                    loading={loadingTransactions || authLoading}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    categoryFilter={categoryFilter}
                    onCategoryChange={setCategoryFilter}
                    typeFilter={typeFilter}
                    onTypeFilterChange={setTypeFilter}
                    sortBy={sortBy}
                    sortOrder={sortOrder}
                    onSortChange={(by, order) => {
                      setSortBy(by);
                      setSortOrder(order);
                    }}
                    categories={categories}
                  />
                </section>
              </>
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      {user && (
        <BottomNav
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
          }}
        />
      )}
    </div>
  );
}
