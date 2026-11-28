"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Account, Transaction, FinancialStats } from "@/lib/db/types";
import { AuthUser } from "@/context/AuthContext";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";
import {
  TransactionFilterState,
  buildStatsQueryParams,
  buildTransactionsQueryParams,
  extractCategories,
} from "@/lib/dashboard-helpers";
import { updateAccountNameApi } from "@/app-services/accounts/AccountsService";

interface UseDashboardDataOptions {
  user: AuthUser | null;
  authLoading: boolean;
  filters: TransactionFilterState;
}

export function useDashboardData({
  user,
  authLoading,
  filters,
}: UseDashboardDataOptions) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [totalTransactions, setTotalTransactions] = useState(0);
  const [stats, setStats] = useState<FinancialStats | null>(null);

  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);

  const {
    selectedAccountId,
    selectedAccountIds,
    selectedAccountType,
    searchQuery,
    categoryFilter,
    typeFilter,
    sortBy,
    sortOrder,
  } = filters;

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
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveAccountsResponse(data);
        }
      }
    } catch (err) {
      console.error("Failed to fetch accounts:", err);
      if (isDownloadedOnPhone()) {
        const cachedResp = await pwaStorage.getAccountsResponse();
        if (cachedResp && cachedResp.accounts && cachedResp.accounts.length > 0) {
          setAccounts(cachedResp.accounts);
        } else {
          const cached = await pwaStorage.getAccounts();
          if (cached && cached.length > 0) {
            setAccounts(cached);
          }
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
      const params = buildStatsQueryParams({
        accountId: selectedAccountId,
        accountType: selectedAccountType,
      });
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
      const params = buildTransactionsQueryParams({
        accountId: selectedAccountId,
        accountIds: selectedAccountIds,
        accountType: selectedAccountType,
        searchQuery,
        categoryFilter,
        typeFilter,
        sortBy,
        sortOrder,
        startDate: filters.startDate,
        endDate: filters.endDate,
        transactionIds: filters.transactionIds,
        limit: 100,
      });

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
          accountIds: selectedAccountIds.length > 0 ? selectedAccountIds : undefined,
          accountType: selectedAccountType !== "all" ? selectedAccountType : undefined,
          search: searchQuery,
          category: categoryFilter !== "all" ? categoryFilter : undefined,
          type: typeFilter !== "all" ? typeFilter : undefined,
          sortBy,
          sortOrder,
          startDate: filters.startDate,
          endDate: filters.endDate,
          transactionIds: filters.transactionIds,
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
  }, [
    user,
    selectedAccountId,
    selectedAccountIds,
    selectedAccountType,
    searchQuery,
    categoryFilter,
    typeFilter,
    sortBy,
    sortOrder,
    filters.startDate,
    filters.endDate,
    filters.transactionIds,
  ]);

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
  const categories = useMemo(() => {
    return extractCategories(transactions);
  }, [transactions]);

  // Update account display name
  const updateAccountName = useCallback(
    async (accountId: string, newName: string) => {
      const updated = await updateAccountNameApi(accountId, newName);
      if (isDownloadedOnPhone()) {
        await pwaStorage.invalidateAccount(accountId);
      }
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === accountId ? { ...acc, name: newName, official_name: newName } : acc
        )
      );
      return updated;
    },
    []
  );

  return {
    accounts,
    stats,
    transactions,
    totalTransactions,
    loadingAccounts,
    loadingStats,
    loadingTransactions,
    categories,
    fetchAccounts,
    fetchStats,
    fetchTransactions,
    refreshAll,
    updateAccountName,
  };
}

export type UseDashboardDataReturn = ReturnType<typeof useDashboardData>;
