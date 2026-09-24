"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Header } from "@/components/Header";
import { NetWorthHero } from "@/components/NetWorthHero";
import { AccountCards, AccountTypeFilter } from "@/components/AccountCards";
import { OverviewMetrics } from "@/components/OverviewMetrics";
import { TransactionsLedger } from "@/components/TransactionsLedger";
import { Account, Transaction, FinancialStats } from "@/lib/db/types";

export default function Home() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [totalTransactions, setTotalTransactions] = useState(0);
  const [stats, setStats] = useState<FinancialStats | null>(null);

  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);

  const [databaseType, setDatabaseType] = useState<string>("sqlite");

  // Filter & Sort state
  const [selectedAccountType, setSelectedAccountType] = useState<AccountTypeFilter>("all");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "expense" | "income">("all");
  const [sortBy, setSortBy] = useState<"date" | "amount" | "name">("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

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

  // Fetch accounts
  const fetchAccounts = useCallback(async () => {
    try {
      setLoadingAccounts(true);
      const res = await fetch("/api/accounts");
      const data = await res.json();
      if (res.ok) {
        setAccounts(data.accounts || []);
      }
    } catch (err) {
      console.error("Failed to fetch accounts:", err);
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  // Fetch stats
  const fetchStats = useCallback(async () => {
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
      }
    } catch (err) {
      console.error("Failed to fetch stats:", err);
    } finally {
      setLoadingStats(false);
    }
  }, [selectedAccountId, selectedAccountType]);

  // Fetch transactions
  const fetchTransactions = useCallback(async () => {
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
        setTransactions(data.transactions || []);
        setTotalTransactions(data.total || 0);
      }
    } catch (err) {
      console.error("Failed to fetch transactions:", err);
    } finally {
      setLoadingTransactions(false);
    }
  }, [selectedAccountId, selectedAccountType, searchQuery, categoryFilter, typeFilter, sortBy, sortOrder]);

  // Initial load
  useEffect(() => {
    fetchAccounts();
    const dbType = process.env.NEXT_PUBLIC_DB_TYPE || "sqlite";
    setDatabaseType(dbType);
  }, [fetchAccounts]);

  // Update stats & transactions whenever account filter changes
  useEffect(() => {
    fetchStats();
    fetchTransactions();
  }, [fetchStats, fetchTransactions]);

  const refreshAll = useCallback(() => {
    fetchAccounts();
    fetchStats();
    fetchTransactions();
  }, [fetchAccounts, fetchStats, fetchTransactions]);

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
        {/* Top Header */}
        <Header onRefresh={refreshAll} databaseType={databaseType} />

        {/* 1. Global Balance Sheet & Total Net Worth (Unchanging top banner) */}
        <section>
          <NetWorthHero stats={stats} loading={loadingStats} />
        </section>

        {/* 2. Multi-Asset Accounts Navigation & Selection */}
        <section>
          <AccountCards
            accounts={accounts}
            selectedAccountId={selectedAccountId}
            onSelectAccount={handleSelectAccount}
            selectedAccountType={selectedAccountType}
            onSelectAccountType={handleSelectAccountType}
            loading={loadingAccounts}
          />
        </section>

        {/* 3. Monthly Cashflow & Spend Activity (Contextual to selected account/type) */}
        <section>
          <OverviewMetrics
            stats={stats}
            loading={loadingStats}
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
            loading={loadingTransactions}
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
      </main>
    </div>
  );
}
