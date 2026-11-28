"use client";

import React, { useState } from "react";
import { Header } from "@/components/Header";
import { BottomNav, NavTab } from "@/components/BottomNav";
import { useAuth } from "@/context/AuthContext";
import { CashflowBreakdown } from "@/components/CashflowBreakdown";
import { BenefitsView } from "@/components/BenefitsView";
import { BillsCalendarView } from "@/components/BillsCalendarView";
import { AccountsView } from "@/components/AccountsView";
import { ProfileView } from "@/components/ProfileView";
import { OverviewView } from "@/components/OverviewView";
import { AuthLanding } from "@/components/AuthLanding";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ViewTabs } from "@/components/ViewTabs";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useTransactionFilters } from "@/hooks/useTransactionFilters";
import { useDashboardData } from "@/hooks/useDashboardData";

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const isOffline = useOnlineStatus();
  const filters = useTransactionFilters();
  const {
    accounts,
    stats,
    transactions,
    totalTransactions,
    loadingAccounts,
    loadingStats,
    loadingTransactions,
    categories,
    refreshAll,
    updateAccountName,
  } = useDashboardData({
    user,
    authLoading,
    filters: filters.filters,
  });

  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefreshAll = () => {
    refreshAll();
    setRefreshKey((prev) => prev + 1);
  };

  return (
    <div className="min-h-screen bg-radial from-[#12172A] via-[#0A0D18] to-[#060810] text-[#F3F4F6]">
      {/* Background glowing ambient light blobs */}
      <div className="fixed top-0 left-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="fixed top-1/3 right-1/4 w-[500px] h-[500px] bg-pink-500/10 rounded-full blur-[140px] pointer-events-none -z-10" />
      <div className="fixed bottom-0 left-1/3 w-[600px] h-[400px] bg-purple-600/10 rounded-full blur-[150px] pointer-events-none -z-10" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:pt-0 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:pb-24 lg:pb-16 space-y-8">
        {/* Offline indicator banner when running on downloaded phone */}
        <OfflineBanner isOffline={isOffline} />

        {/* Top Header */}
        <Header onRefresh={handleRefreshAll} onNavigateToProfile={() => setActiveTab("profile")} />

        {!user && !authLoading ? (
          <AuthLanding />
        ) : (
          <>
            {/* View Switcher Tabs (Overview vs Breakdown vs Benefits vs Accounts) */}
            <ViewTabs activeTab={activeTab} onTabChange={setActiveTab} />

            {activeTab === "breakdown" ? (
              <CashflowBreakdown
                userId={user?.id || ""}
                initialAccountId={filters.selectedAccountId}
                isOffline={isOffline}
                onNavigateToTransactions={(params) => {
                  filters.focusCashflowTransactions(params);
                  setActiveTab("accounts");
                  setTimeout(() => {
                    document.getElementById("transactions-ledger-section")?.scrollIntoView({ behavior: "smooth" });
                  }, 100);
                }}
              />
            ) : activeTab === "bills" ? (
              <BillsCalendarView isOffline={isOffline} refreshTrigger={refreshKey} />
            ) : activeTab === "benefits" ? (
              <BenefitsView
                isOffline={isOffline}
                refreshTrigger={refreshKey}
                onFocusBenefitTransactions={(params) => {
                  filters.focusBenefitTransactions(params);
                  setActiveTab("accounts");
                  setTimeout(() => {
                    document.getElementById("transactions-ledger-section")?.scrollIntoView({ behavior: "smooth" });
                  }, 100);
                }}
              />
            ) : activeTab === "accounts" ? (
              <AccountsView
                accounts={accounts}
                stats={stats}
                loadingAccounts={loadingAccounts || authLoading}
                loadingStats={loadingStats || authLoading}
                selectedAccountId={filters.selectedAccountId}
                onSelectAccount={filters.handleSelectAccount}
                selectedAccountIds={filters.selectedAccountIds}
                onSelectAccounts={filters.handleSelectAccounts}
                selectedAccountType={filters.selectedAccountType}
                onSelectAccountType={filters.handleSelectAccountType}
                transactions={transactions}
                totalTransactions={totalTransactions}
                loadingTransactions={loadingTransactions || authLoading}
                searchQuery={filters.searchQuery}
                onSearchChange={filters.setSearchQuery}
                categoryFilter={filters.categoryFilter}
                onCategoryChange={filters.setCategoryFilter}
                typeFilter={filters.typeFilter}
                onTypeFilterChange={filters.setTypeFilter}
                sortBy={filters.sortBy}
                sortOrder={filters.sortOrder}
                onSortChange={filters.handleSortChange}
                categories={categories}
                focusContext={filters.focusContext}
                onClearFocus={filters.clearFocusContext}
                onNavigateToBreakdown={(accId) => {
                  if (accId) filters.handleSelectAccount(accId);
                  setActiveTab("breakdown");
                }}
                onRefresh={refreshAll}
                onUpdateAccountName={updateAccountName}
              />
            ) : activeTab === "profile" ? (
              <ProfileView onRefresh={refreshAll} />
            ) : (
              <OverviewView
                stats={stats}
                loadingStats={loadingStats || authLoading}
                accounts={accounts}
                loadingAccounts={loadingAccounts || authLoading}
                selectedAccountId={filters.selectedAccountId}
                onSelectAccount={filters.handleSelectAccount}
                selectedAccountType={filters.selectedAccountType}
                onSelectAccountType={filters.handleSelectAccountType}
                onResetAllFilters={filters.handleResetAllFilters}
                onUpdateAccountName={updateAccountName}
                onRefresh={refreshAll}
              />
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
