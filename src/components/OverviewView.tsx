"use client";

import React from "react";
import { Account, FinancialStats } from "@/lib/db/types";
import { NetWorthHero } from "@/components/NetWorthHero";
import { AccountCards, AccountTypeFilter } from "@/components/AccountCards";
import { OverviewMetrics } from "@/components/OverviewMetrics";
import { CashflowSankey } from "@/components/CashflowSankey";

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

      {/* 4. Cashflow Summary Sankey Diagram Visualization */}
      <section>
        <CashflowSankey stats={stats} loading={loadingStats} />
      </section>
    </>
  );
}

