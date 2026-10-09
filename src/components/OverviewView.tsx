"use client";

import React from "react";
import { Account, FinancialStats } from "@/lib/db/types";
import { NetWorthHero } from "@/components/NetWorthHero";
import { AccountCards, AccountTypeFilter } from "@/components/AccountCards";
import { OverviewMetrics } from "@/components/OverviewMetrics";
import { BillsCalendarView } from "@/components/BillsCalendarView";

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
  isOffline?: boolean;
  refreshTrigger?: number | boolean;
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
  isOffline = false,
  refreshTrigger,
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

      {/* 4. Bill Due Dates & Statement Calendar */}
      <section id="bills-calendar" className="pt-2">
        <BillsCalendarView isOffline={isOffline} refreshTrigger={refreshTrigger} />
      </section>
    </>
  );
}

