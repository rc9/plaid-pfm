"use client";

import React from "react";
import { Account, FinancialStats, Transaction } from "@/lib/db/types";
import { NetWorthHero } from "@/components/NetWorthHero";
import { AccountCards, AccountTypeFilter } from "@/components/AccountCards";
import { OverviewMetrics } from "@/components/OverviewMetrics";
import { TransactionsLedger } from "@/components/TransactionsLedger";

export interface OverviewViewProps {
  stats: FinancialStats | null;
  loadingStats: boolean;
  accounts: Account[];
  loadingAccounts: boolean;
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  selectedAccountType: AccountTypeFilter;
  onSelectAccountType: (type: AccountTypeFilter) => void;
  onResetAllFilters: () => void;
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
}

export function OverviewView({
  stats,
  loadingStats,
  accounts,
  loadingAccounts,
  selectedAccountId,
  onSelectAccount,
  selectedAccountType,
  onSelectAccountType,
  onResetAllFilters,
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
}: OverviewViewProps) {
  return (
    <>
      {/* 1. Global Balance Sheet & Total Net Worth */}
      <section>
        <NetWorthHero stats={stats} loading={loadingStats} />
      </section>

      {/* 2. Multi-Asset Accounts Navigation & Selection */}
      <section>
        <AccountCards
          accounts={accounts}
          selectedAccountId={selectedAccountId}
          onSelectAccount={onSelectAccount}
          selectedAccountType={selectedAccountType}
          onSelectAccountType={onSelectAccountType}
          loading={loadingAccounts}
        />
      </section>

      {/* 3. Monthly Cashflow & Spend Activity */}
      <section>
        <OverviewMetrics
          stats={stats}
          loading={loadingStats}
          selectedAccountId={selectedAccountId}
          selectedAccountType={selectedAccountType}
          onClearAccountFilter={() => onSelectAccount("all")}
          onResetAllFilters={onResetAllFilters}
        />
      </section>

      {/* 4. Interactive Transactions Ledger */}
      <section>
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
        />
      </section>
    </>
  );
}
