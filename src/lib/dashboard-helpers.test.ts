import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStatsQueryParams,
  buildTransactionsQueryParams,
  extractCategories,
  applyAccountTypeFilter,
  applyAccountFilter,
  resetTransactionFilters,
  DEFAULT_TRANSACTION_FILTERS,
  TransactionFilterState,
} from "./dashboard-helpers";

test("Dashboard Helpers - buildStatsQueryParams", async (t) => {
  await t.test("returns empty params when all are default or omitted", () => {
    const params1 = buildStatsQueryParams({});
    assert.equal(params1.toString(), "");

    const params2 = buildStatsQueryParams({ accountId: "all", accountType: "all" });
    assert.equal(params2.toString(), "");
  });

  await t.test("sets accountId and accountType when specified", () => {
    const params = buildStatsQueryParams({ accountId: "acc_123", accountType: "credit" });
    assert.equal(params.get("accountId"), "acc_123");
    assert.equal(params.get("accountType"), "credit");
  });
});

test("Dashboard Helpers - buildTransactionsQueryParams", async (t) => {
  await t.test("handles defaults without empty search or 'all' filters", () => {
    const params = buildTransactionsQueryParams({
      accountId: "all",
      accountType: "all",
      categoryFilter: "all",
      typeFilter: "all",
      searchQuery: "   ",
      sortBy: "date",
      sortOrder: "desc",
      limit: 100,
    });

    assert.equal(params.has("accountId"), false);
    assert.equal(params.has("accountType"), false);
    assert.equal(params.has("category"), false);
    assert.equal(params.has("type"), false);
    assert.equal(params.has("search"), false);
    assert.equal(params.get("sortBy"), "date");
    assert.equal(params.get("sortOrder"), "desc");
    assert.equal(params.get("limit"), "100");
  });

  await t.test("includes all active filters correctly", () => {
    const params = buildTransactionsQueryParams({
      accountId: "acc_456",
      accountType: "depository",
      categoryFilter: "Food & Dining",
      typeFilter: "expense",
      searchQuery: "Starbucks",
      sortBy: "amount",
      sortOrder: "asc",
      limit: 50,
    });

    assert.equal(params.get("accountId"), "acc_456");
    assert.equal(params.get("accountType"), "depository");
    assert.equal(params.get("category"), "Food & Dining");
    assert.equal(params.get("type"), "expense");
    assert.equal(params.get("search"), "Starbucks");
    assert.equal(params.get("sortBy"), "amount");
    assert.equal(params.get("sortOrder"), "asc");
    assert.equal(params.get("limit"), "50");
  });
});

test("Dashboard Helpers - extractCategories", async (t) => {
  await t.test("extracts unique, sorted, non-empty categories", () => {
    const transactions = [
      { category: "Travel" },
      { category: "Food & Drink" },
      { category: "Travel" },
      { category: null },
      { category: "" },
      { category: "   " },
      { category: "Bills" },
    ];

    const categories = extractCategories(transactions);
    assert.deepEqual(categories, ["Bills", "Food & Drink", "Travel"]);
  });

  await t.test("returns empty array for empty transaction list", () => {
    assert.deepEqual(extractCategories([]), []);
  });
});

test("Dashboard Helpers - Filter State Transitions", async (t) => {
  const customState: TransactionFilterState = {
    selectedAccountType: "credit",
    selectedAccountId: "acc_card_1",
    categoryFilter: "Shopping",
    typeFilter: "expense",
    searchQuery: "Amazon",
    sortBy: "amount",
    sortOrder: "asc",
  };

  await t.test("applyAccountTypeFilter resets accountId and categoryFilter", () => {
    const updated = applyAccountTypeFilter(customState, "depository");
    assert.equal(updated.selectedAccountType, "depository");
    assert.equal(updated.selectedAccountId, "all");
    assert.equal(updated.categoryFilter, "all");
    // Preserves unrelated filters
    assert.equal(updated.searchQuery, "Amazon");
    assert.equal(updated.typeFilter, "expense");
    assert.equal(updated.sortBy, "amount");
  });

  await t.test("applyAccountFilter updates accountId and resets categoryFilter", () => {
    const updated = applyAccountFilter(customState, "acc_card_2");
    assert.equal(updated.selectedAccountId, "acc_card_2");
    assert.equal(updated.categoryFilter, "all");
    assert.equal(updated.selectedAccountType, "credit");
  });

  await t.test("resetTransactionFilters resets back to defaults", () => {
    const reset = resetTransactionFilters();
    assert.deepEqual(reset, DEFAULT_TRANSACTION_FILTERS);
  });
});
