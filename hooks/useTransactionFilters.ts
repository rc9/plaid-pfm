"use client";

import { useState, useCallback } from "react";
import { AccountTypeFilter } from "@/components/AccountCards";
import {
  DEFAULT_TRANSACTION_FILTERS,
  TransactionFilterState,
  applyAccountTypeFilter,
  applyAccountFilter,
  applyAccountsFilter,
  resetTransactionFilters,
} from "@/lib/dashboard-helpers";

export function useTransactionFilters(initialState?: Partial<TransactionFilterState>) {
  const [filters, setFilters] = useState<TransactionFilterState>({
    ...DEFAULT_TRANSACTION_FILTERS,
    ...initialState,
  });

  const handleSelectAccountType = useCallback((type: AccountTypeFilter) => {
    setFilters((prev) => applyAccountTypeFilter(prev, type));
  }, []);

  const handleSelectAccount = useCallback((accountId: string) => {
    setFilters((prev) => applyAccountFilter(prev, accountId));
  }, []);

  const handleSelectAccounts = useCallback((accountIds: string[]) => {
    setFilters((prev) => applyAccountsFilter(prev, accountIds));
  }, []);

  const handleResetAllFilters = useCallback(() => {
    setFilters(resetTransactionFilters());
  }, []);

  const setSearchQuery = useCallback((searchQuery: string) => {
    setFilters((prev) => ({ ...prev, searchQuery }));
  }, []);

  const setCategoryFilter = useCallback((categoryFilter: string) => {
    setFilters((prev) => ({ ...prev, categoryFilter }));
  }, []);

  const setTypeFilter = useCallback((typeFilter: "all" | "expense" | "income") => {
    setFilters((prev) => ({ ...prev, typeFilter }));
  }, []);

  const setSortBy = useCallback((sortBy: "date" | "amount" | "name") => {
    setFilters((prev) => ({ ...prev, sortBy }));
  }, []);

  const setSortOrder = useCallback((sortOrder: "asc" | "desc") => {
    setFilters((prev) => ({ ...prev, sortOrder }));
  }, []);

  const handleSortChange = useCallback(
    (sortBy: "date" | "amount" | "name", sortOrder: "asc" | "desc") => {
      setFilters((prev) => ({ ...prev, sortBy, sortOrder }));
    },
    []
  );

  const focusBenefitTransactions = useCallback(
    (params: {
      accountId?: string;
      transactionIds: string[];
      title: string;
      subtitle?: string;
    }) => {
      setFilters((prev) => ({
        ...prev,
        selectedAccountType: "all",
        selectedAccountId: params.accountId || "all",
        selectedAccountIds: params.accountId && params.accountId !== "all" ? [params.accountId] : [],
        searchQuery: "",
        categoryFilter: "all",
        typeFilter: "all",
        startDate: undefined,
        endDate: undefined,
        transactionIds: params.transactionIds,
        focusContext: {
          type: "benefit",
          title: params.title,
          subtitle: params.subtitle,
        },
      }));
    },
    []
  );

  const focusCashflowTransactions = useCallback(
    (params: {
      category?: string;
      type?: "all" | "expense" | "income";
      startDate?: string;
      endDate?: string;
      accountId?: string;
      title: string;
      subtitle?: string;
    }) => {
      setFilters((prev) => ({
        ...prev,
        selectedAccountType: "all",
        selectedAccountId: params.accountId || "all",
        selectedAccountIds: params.accountId && params.accountId !== "all" ? [params.accountId] : [],
        searchQuery: "",
        categoryFilter: params.category || "all",
        typeFilter: params.type || "all",
        startDate: params.startDate,
        endDate: params.endDate,
        transactionIds: undefined,
        focusContext: {
          type: "cashflow",
          title: params.title,
          subtitle: params.subtitle,
        },
      }));
    },
    []
  );

  const clearFocusContext = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      startDate: undefined,
      endDate: undefined,
      transactionIds: undefined,
      focusContext: undefined,
    }));
  }, []);

  return {
    filters,
    selectedAccountType: filters.selectedAccountType,
    selectedAccountId: filters.selectedAccountId,
    selectedAccountIds: filters.selectedAccountIds,
    searchQuery: filters.searchQuery,
    categoryFilter: filters.categoryFilter,
    typeFilter: filters.typeFilter,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
    focusContext: filters.focusContext,
    handleSelectAccountType,
    handleSelectAccount,
    handleSelectAccounts,
    handleResetAllFilters,
    setSearchQuery,
    setCategoryFilter,
    setTypeFilter,
    setSortBy,
    setSortOrder,
    handleSortChange,
    focusBenefitTransactions,
    focusCashflowTransactions,
    clearFocusContext,
  };
}

export type UseTransactionFiltersReturn = ReturnType<typeof useTransactionFilters>;
