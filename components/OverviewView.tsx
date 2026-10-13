"use client";

import React, { useState } from "react";
import { Account, FinancialStats } from "@/lib/db/types";
import { NetWorthHero } from "@/components/NetWorthHero";
import { AccountCards, AccountTypeFilter } from "@/components/AccountCards";
import { OverviewMetrics } from "@/components/OverviewMetrics";
import { CashflowSankey } from "@/components/CashflowSankey";
import { EditAccountModal } from "@/components/EditAccountModal";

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
  onUpdateAccountName?: (accountId: string, newName: string) => Promise<Account | void>;
  onRefresh?: () => void;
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
  onUpdateAccountName,
  onRefresh,
}: OverviewViewProps) {
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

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
          onEditAccount={setEditingAccount}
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

      {/* Edit Account Modal */}
      <EditAccountModal
        isOpen={Boolean(editingAccount)}
        onClose={() => setEditingAccount(null)}
        account={editingAccount}
        onConfirm={async (account, newName) => {
          if (onUpdateAccountName) {
            await onUpdateAccountName(account.id, newName);
          }
          if (onRefresh) {
            onRefresh();
          }
        }}
      />
    </>
  );
}

