import test from "node:test";
import assert from "node:assert/strict";
import { PrismaPostgresAdapter } from "../lib/db/prisma-postgres";
import { Account, Transaction } from "../lib/db/types";
import { seedDemoData, seedPlaidOverrideAccounts, SAMPLE_OVERRIDE_ACCOUNTS } from "../lib/mock-data";
import { getCategoryMeta } from "../lib/categories";
import { matchCardConfig, PRIORITIZED_CARD_CONFIGS } from "../lib/benefits/config";
import {
  calculatePeriodWindow,
  transactionMatchesCriteria,
} from "../lib/benefits/evaluator";
import { BenefitsService, BillsService } from "../services";
import { screenCache } from "../lib/cache/screen-cache";

const TEST_DATABASE_URL =
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public";

test("PostgreSQL + Prisma Database Layer", async (t) => {
  const adapter = new PrismaPostgresAdapter(TEST_DATABASE_URL);
  let testUser: any;
  let prisma: any;

  await t.test("initializes connection successfully and resets clean test state", async () => {
    await adapter.init();
    prisma = (adapter as any).prisma;
    testUser = await adapter.upsertUser({
      email: "test_pg_suite@egopfm.local",
      name: "PG Suite Tester",
    });
    const existing = await adapter.getPlaidLinks(testUser.id);
    for (const link of existing) {
      await adapter.deletePlaidLink(link.id, testUser.id);
    }
    await prisma.accountBenefitState.deleteMany({
      where: { accountId: "acc_test_united_quest" },
    });
    await prisma.transaction.deleteMany({
      where: {
        OR: [
          { account: { userId: testUser.id } },
          { accountId: "acc_test_united_quest" },
        ],
      },
    });
    await prisma.account.deleteMany({
      where: {
        OR: [
          { userId: testUser.id },
          { id: "acc_test_united_quest" },
        ],
      },
    });
    assert.ok(true);
  });

  await t.test("PlaidLink lifecycle: save, get, update cursor, and delete", async () => {
    // 1. Save PlaidLink
    const saved = await adapter.savePlaidLink({
      id: "item_test_pg_1",
      item_id: "plaid_id_pg_1",
      access_token: "access_token_pg_test_123",
      institution_id: "ins_123",
      institution_name: "Test Bank PG",
      sync_cursor: "cursor_initial",
      status: "good",
      user_id: testUser.id,
    });

    assert.equal(saved.id, "item_test_pg_1");
    assert.equal(saved.item_id, "plaid_id_pg_1");
    assert.equal(saved.institution_name, "Test Bank PG");
    assert.equal(saved.user_id, testUser.id);

    // 2. Retrieve PlaidLink by id and item_id
    const byId = await adapter.getPlaidLink("item_test_pg_1", testUser.id);
    assert.ok(byId);
    assert.equal(byId?.id, "item_test_pg_1");

    const byItemId = await adapter.getPlaidLink("plaid_id_pg_1", testUser.id);
    assert.ok(byItemId);
    assert.equal(byItemId?.id, "item_test_pg_1");

    // 3. Update cursor
    await adapter.updatePlaidLinkCursor("item_test_pg_1", "cursor_updated_456");
    const updated = await adapter.getPlaidLink("item_test_pg_1", testUser.id);
    assert.equal(updated?.sync_cursor, "cursor_updated_456");
  });

  await t.test("Account lifecycle: save, de-duplicate, retrieve", async () => {
    const acc1: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_pg_depository",
      plaid_account_id: "acc_pg_depository",
      user_id: testUser.id,
      item_id: "item_test_pg_1",
      name: "Premier Checking",
      official_name: "Chase Premier Checking",
      mask: "9876",
      type: "depository",
      subtype: "checking",
      current_balance: 15400.5,
      available_balance: 15400.5,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: null,
    };

    const acc2: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_pg_credit",
      plaid_account_id: "acc_pg_credit",
      user_id: testUser.id,
      item_id: "item_test_pg_1",
      name: "Sapphire Card",
      official_name: "Chase Sapphire Reserve",
      mask: "5432",
      type: "credit",
      subtype: "credit card",
      current_balance: 2400.75,
      available_balance: 7599.25,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
    };

    const acc3: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_pg_investment",
      plaid_account_id: "acc_pg_investment",
      user_id: testUser.id,
      item_id: "item_test_pg_1",
      name: "Vanguard Total Market",
      official_name: "Vanguard Brokerage Account",
      mask: "1122",
      type: "investment",
      subtype: "brokerage",
      current_balance: 55000,
      available_balance: null,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: null,
    };

    await adapter.saveAccounts([acc1, acc2, acc3]);

    const accounts = await adapter.getAccounts({ userId: testUser.id });
    assert.ok(accounts.length >= 3);

    const depository = await adapter.getAccount("acc_pg_depository", testUser.id);
    assert.ok(depository);
    assert.equal(depository?.current_balance, 15400.5);

    // Test de-duplication: saving with same mask & name reuses id
    const duplicateInput: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_different_id",
      plaid_account_id: "acc_different_id",
      user_id: testUser.id,
      item_id: "item_test_pg_1",
      name: "Premier Checking",
      official_name: "Chase Premier Checking",
      mask: "9876",
      type: "depository",
      subtype: "checking",
      current_balance: 16000,
      available_balance: 16000,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: null,
    };

    await adapter.saveAccounts([duplicateInput]);
    const updatedDepository = await adapter.getAccount("acc_pg_depository", testUser.id);
    assert.equal(updatedDepository?.current_balance, 16000);
  });

  await t.test("Transaction lifecycle: upsert, filter, paginate, sort", async () => {
    const txs: Omit<Transaction, "created_at" | "updated_at">[] = [
      {
        id: "tx_pg_1",
        account_id: "acc_pg_credit",
        amount: 85.5,
        date: "2026-09-20",
        authorized_date: "2026-09-19",
        name: "Whole Foods Market",
        merchant_name: "Whole Foods",
        category: "Groceries",
        category_detailed: "Supermarkets",
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_pg_2",
        account_id: "acc_pg_credit",
        amount: 45.0,
        date: "2026-09-22",
        authorized_date: null,
        name: "Blue Bottle Coffee",
        merchant_name: "Blue Bottle",
        category: "Dining",
        category_detailed: "Coffee Shops",
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: "Morning coffee",
      },
      {
        id: "tx_pg_3",
        account_id: "acc_pg_depository",
        amount: -4500.0,
        date: "2026-09-15",
        authorized_date: null,
        name: "Payroll Direct Deposit",
        merchant_name: "Acme Corp",
        category: "Income",
        category_detailed: "Salary",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
    ];

    await adapter.upsertTransactions(txs);

    // All transactions
    const all = await adapter.getTransactions({ accountId: "acc_pg_credit", userId: testUser.id });
    assert.equal(all.total, 2);

    // Filter by search
    const searchResult = await adapter.getTransactions({ search: "coffee", userId: testUser.id });
    assert.equal(searchResult.total, 1);
    assert.equal(searchResult.transactions[0].name, "Blue Bottle Coffee");
    assert.equal(searchResult.transactions[0].notes, "Morning coffee");

    // Filter by expense
    const expenses = await adapter.getTransactions({ type: "expense", userId: testUser.id });
    assert.ok(expenses.total >= 2);

    // Filter by income
    const income = await adapter.getTransactions({ type: "income", userId: testUser.id });
    assert.ok(income.total >= 1);
    assert.equal(income.transactions[0].name, "Payroll Direct Deposit");

    // Filter by specific transactionIds
    const byIds = await adapter.getTransactions({
      transactionIds: ["tx_pg_2"],
      userId: testUser.id,
    });
    assert.equal(byIds.total, 1);
    assert.equal(byIds.transactions[0].id, "tx_pg_2");
  });

  await t.test("Financial stats calculation", async () => {
    const stats = await adapter.getTransactionStats({ userId: testUser.id });

    assert.ok(stats.totalSpend >= 130.5);
    assert.ok(stats.totalIncome >= 4500);
    assert.ok(stats.netCashflow > 0);
    assert.ok(stats.totalAssets >= 71000); // 16000 checking + 55000 investment
    assert.ok(stats.totalLiabilities >= 2400.75); // 2400.75 credit debt
    assert.ok(stats.netWorth > 60000);

    // Categories
    assert.ok(stats.categories.length >= 2);
    const groceryCat = stats.categories.find((c) => c.category === "Groceries");
    assert.ok(groceryCat);
    assert.equal(groceryCat?.amount, 85.5);
    assert.equal(groceryCat?.icon, "food");
    assert.equal(groceryCat?.highLevelCategory, "Food & Dining");

    // Income categories
    assert.ok(stats.incomeCategories);
    assert.ok(stats.incomeCategories.length >= 1);
    const incomeCat = stats.incomeCategories.find((c) => c.category === "Income" || c.category === "Payroll");
    assert.ok(incomeCat);
    assert.ok(incomeCat.amount > 0);

    // Account summaries
    assert.ok(stats.accounts.length >= 3);
  });

  await t.test("Cashflow Breakdown calculations and filters", async () => {
    // 1. Monthly breakdown
    const monthly = await adapter.getCashflowBreakdown({
      userId: testUser.id,
      timeframe: "monthly",
      month: "2026-09",
    });

    assert.equal(monthly.timeframe, "monthly");
    assert.equal(monthly.selectedPeriod, "2026-09");
    assert.ok(monthly.inflow >= 4500);
    assert.ok(monthly.outflow >= 130.5);
    assert.ok(monthly.net > 0);
    assert.ok(monthly.savingsRate > 0);
    assert.ok(monthly.comparisonMonths.length >= 1);
    assert.ok(monthly.topOutflows.length >= 2);
    assert.ok(monthly.topInflows.length >= 1);
    assert.ok(monthly.topOutflows[0].icon);
    assert.ok(monthly.topOutflows[0].highLevelCategory);
    assert.ok(monthly.topInflows[0].icon);
    assert.ok(monthly.topInflows[0].highLevelCategory);
    assert.ok(monthly.categoriesMeta);
    assert.equal(monthly.categoriesMeta["Groceries"]?.icon, "food");
    assert.equal(monthly.categoriesMeta["Groceries"]?.highLevelCategory, "Food & Dining");

    // Check comparison month & descending order (most recent first)
    assert.ok(monthly.comparisonMonths.length >= 2);
    for (let i = 0; i < monthly.comparisonMonths.length - 1; i++) {
      assert.ok(
        monthly.comparisonMonths[i].month > monthly.comparisonMonths[i + 1].month,
        `Expected comparisonMonths[${i}] (${monthly.comparisonMonths[i].month}) > comparisonMonths[${i + 1}] (${monthly.comparisonMonths[i + 1].month})`
      );
    }
    const sepComp = monthly.comparisonMonths.find((m) => m.month === "2026-09");
    assert.ok(sepComp);
    assert.equal(sepComp?.label, "Sep");
    assert.ok(sepComp?.outflow >= 130.5);

    // 2. Yearly breakdown with Category filter
    const yearlyFiltered = await adapter.getCashflowBreakdown({
      userId: testUser.id,
      timeframe: "yearly",
      year: "2026",
      category: "Groceries",
    });

    assert.equal(yearlyFiltered.timeframe, "yearly");
    assert.equal(yearlyFiltered.isCategoryFiltered, true);
    assert.equal(yearlyFiltered.filteredCategoryName, "Groceries");
    assert.ok(yearlyFiltered.outflow >= 85.5);
    assert.ok(yearlyFiltered.categoryShareOfTotal !== undefined);
    assert.ok(yearlyFiltered.comparisonMonths.length >= 2);
    for (let i = 0; i < yearlyFiltered.comparisonMonths.length - 1; i++) {
      assert.ok(
        yearlyFiltered.comparisonMonths[i].month > yearlyFiltered.comparisonMonths[i + 1].month,
        `Expected yearly comparisonMonths[${i}] (${yearlyFiltered.comparisonMonths[i].month}) > comparisonMonths[${i + 1}] (${yearlyFiltered.comparisonMonths[i + 1].month})`
      );
    }
    const yrItem = yearlyFiltered.comparisonMonths.find((m) => m.month === "2026" || m.label === "2026");
    assert.ok(yrItem);
    assert.equal(yrItem?.label, "2026");
    assert.ok(yrItem?.outflow >= 85.5);
    assert.equal(yearlyFiltered.topOutflows.length, 1);
    assert.equal(yearlyFiltered.topOutflows[0].category, "Groceries");
    assert.equal(yearlyFiltered.topOutflows[0].icon, "food");
    assert.equal(yearlyFiltered.topOutflows[0].highLevelCategory, "Food & Dining");

    // 3. Filter by Account
    const accFiltered = await adapter.getCashflowBreakdown({
      userId: testUser.id,
      accountId: "acc_pg_credit",
    });

    assert.equal(accFiltered.isAccountFiltered, true);
    assert.ok(accFiltered.filteredAccountName);
    assert.deepEqual(accFiltered.filteredAccountIds, ["acc_pg_credit"]);
    assert.ok(accFiltered.outflow >= 130.5);
    assert.ok(accFiltered.accounts.length >= 1);
    const sepAccComp = accFiltered.comparisonMonths.find((m) => m.month === "2026-09");
    assert.ok(sepAccComp);
    assert.ok(sepAccComp?.outflow >= 130.5);

    // 4. Multi-select Accounts
    const multiAccFiltered = await adapter.getCashflowBreakdown({
      userId: testUser.id,
      accountIds: ["acc_pg_credit", "acc_pg_depository"],
    });
    assert.equal(multiAccFiltered.isAccountFiltered, true);
    assert.deepEqual(multiAccFiltered.filteredAccountIds, ["acc_pg_credit", "acc_pg_depository"]);
    assert.ok(multiAccFiltered.outflow >= 130.5);
    assert.ok(multiAccFiltered.inflow >= 4500);
    const sepMultiComp = multiAccFiltered.comparisonMonths.find((m) => m.month === "2026-09");
    assert.ok(sepMultiComp);
    assert.ok(sepMultiComp?.outflow >= 130.5);
    assert.ok(sepMultiComp?.inflow >= 4500);

    // 5. Multi-select Categories
    const multiCatFiltered = await adapter.getCashflowBreakdown({
      userId: testUser.id,
      timeframe: "monthly",
      month: "2026-09",
      categories: ["Groceries", "Dining"],
    });
    assert.equal(multiCatFiltered.isCategoryFiltered, true);
    assert.deepEqual(multiCatFiltered.filteredCategories, ["Groceries", "Dining"]);
    assert.equal(multiCatFiltered.filteredCategoryName, "Groceries, Dining");
    assert.ok(multiCatFiltered.outflow >= 130.5);
    const sepCatComp = multiCatFiltered.comparisonMonths.find((m) => m.month === "2026-09");
    assert.ok(sepCatComp);
    assert.ok(sepCatComp?.outflow >= 130.5);

    // 6. Cashflow Heuristic Verification (RYO-95)
    await adapter.upsertTransactions([
      {
        id: "tx_test_transfer_out",
        account_id: "acc_pg_depository",
        amount: 500.0,
        date: "2026-09-10",
        authorized_date: null,
        name: "Internet transfer from Spending account",
        merchant_name: null,
        category: "Transfer",
        category_detailed: "TRANSFER_OUT_ACCOUNT_TRANSFER",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_test_interbank_transfer",
        account_id: "acc_pg_depository",
        amount: 1500.0,
        date: "2026-09-11",
        authorized_date: null,
        name: "ONLINE TRANSFER TO ALLY BANK CHK",
        merchant_name: null,
        category: "Transfer",
        category_detailed: "TRANSFER_OUT_ACCOUNT_TRANSFER",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_test_cc_autopay",
        account_id: "acc_pg_credit",
        amount: -500.0,
        date: "2026-09-12",
        authorized_date: null,
        name: "AUTOPAY PAYMENT - THANK YOU",
        merchant_name: null,
        category: "Loan Payments",
        category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_test_venmo",
        account_id: "acc_pg_depository",
        amount: -300.0,
        date: "2026-09-13",
        authorized_date: null,
        name: "Venmo cashout transfer to checking",
        merchant_name: "Venmo",
        category: "Transfer",
        category_detailed: "TRANSFER_IN_PERSONAL_TRANSFER",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_test_check",
        account_id: "acc_pg_depository",
        amount: -500.0,
        date: "2026-09-14",
        authorized_date: null,
        name: "Mobile Check Deposit",
        merchant_name: null,
        category: "Deposit",
        category_detailed: "CHECK_DEPOSIT",
        pending: false,
        payment_channel: "check",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_test_brokerage",
        account_id: "acc_pg_investment",
        amount: -1000.0,
        date: "2026-09-15",
        authorized_date: null,
        name: "Increase from Brokerage activity",
        merchant_name: null,
        category: "Investment",
        category_detailed: "INVESTMENT_ACTIVITY",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
    ]);

    const breakdownHeuristics = await adapter.getCashflowBreakdown({
      userId: testUser.id,
      timeframe: "monthly",
      month: "2026-09",
    });

    // Inflow must include: Payroll 4500 + Venmo 300 + Check 500 + Brokerage 1000 = 6300
    // Must NOT include: AUTOPAY PAYMENT - THANK YOU (-500)
    assert.equal(breakdownHeuristics.inflow, 6300);

    // Outflow must include: Blue Bottle 45 + Groceries 85.5 = 130.5
    // Must NOT include: Internet transfer (500) or ONLINE TRANSFER TO ALLY BANK CHK (1500)
    assert.equal(breakdownHeuristics.outflow, 130.5);

    // Net must be 6300 - 130.5 = 6169.5
    assert.equal(breakdownHeuristics.net, 6169.5);

    // Verify stats also respect heuristic and active month resolution
    const statsHeuristics = await adapter.getTransactionStats({ userId: testUser.id });
    assert.equal(statsHeuristics.totalSpend, 130.5);
    assert.equal(statsHeuristics.totalIncome, 6300);
    assert.equal(statsHeuristics.netCashflow, 6169.5);
    assert.equal(statsHeuristics.period, "2026-09");
    assert.equal(statsHeuristics.periodLabel, "September 2026");

    // Explicit month filter
    const statsMonth = await adapter.getTransactionStats({ userId: testUser.id, month: "2026-09" });
    assert.equal(statsMonth.netCashflow, 6169.5);
    assert.equal(statsMonth.period, "2026-09");

    // All-time filter
    const statsAllTime = await adapter.getTransactionStats({ userId: testUser.id, allTime: true });
    assert.equal(statsAllTime.netCashflow, 6169.5);
    assert.equal(statsAllTime.period, "all");
    assert.equal(statsAllTime.periodLabel, "All Time");
  });

  await t.test("Cascade delete on PlaidLink", async () => {
    await adapter.deletePlaidLink("item_test_pg_1", testUser.id);

    const item = await adapter.getPlaidLink("item_test_pg_1", testUser.id);
    assert.equal(item, null);

    const accounts = await adapter.getAccounts({ userId: testUser.id, itemId: "item_test_pg_1" });
    assert.equal(accounts.length, 0);

    const txs = await adapter.getTransactions({ accountId: "acc_pg_credit", userId: testUser.id });
    assert.equal(txs.total, 0);
  });

  await t.test("Category Taxonomy & Icon Mapping", async () => {
    // Plaid PFC mapping
    assert.equal(getCategoryMeta("FOOD_AND_DRINK").icon, "food");
    assert.equal(getCategoryMeta("FOOD_AND_DRINK_RESTAURANT").icon, "food");
    assert.equal(getCategoryMeta("RENT_AND_UTILITIES").icon, "housing");
    assert.equal(getCategoryMeta("TRANSPORTATION").icon, "transport");
    assert.equal(getCategoryMeta("GENERAL_MERCHANDISE").icon, "shopping");
    assert.equal(getCategoryMeta("MEDICAL").icon, "health");
    assert.equal(getCategoryMeta("INVESTMENTS").icon, "investment");
    assert.equal(getCategoryMeta("LOAN_PAYMENTS").icon, "loan");

    // Free text / granular categories
    assert.equal(getCategoryMeta("Food & Dining").icon, "food");
    assert.equal(getCategoryMeta("Groceries").icon, "food");
    assert.equal(getCategoryMeta("Housing & Real Estate").icon, "housing");
    assert.equal(getCategoryMeta("Auto Loan Payment").icon, "loan");
    assert.equal(getCategoryMeta("Uber").icon, "transport");
    assert.equal(getCategoryMeta("Tech").icon, "shopping");
    assert.equal(getCategoryMeta("Netflix").icon, "entertainment");
    assert.equal(getCategoryMeta("Gym").icon, "health");
    assert.equal(getCategoryMeta("Direct Deposit").icon, "income");
    assert.equal(getCategoryMeta("High-Yield Interest").icon, "savings");
    assert.equal(getCategoryMeta(null).icon, "general");
    assert.equal(getCategoryMeta("Unknown").icon, "general");
  });

  await t.test("Credit Card Benefits Tracking & Incremental Evaluation", async () => {
    // 1. Verify Card Configuration matching
    const amexGold = matchCardConfig("American Express Gold Card", "Gold Card");
    assert.ok(amexGold);
    assert.equal(amexGold?.id, "amex_gold");
    assert.equal(amexGold?.benefits.length, 4);

    const quest = matchCardConfig("United Quest Card", "Chase United Quest");
    assert.ok(quest);
    assert.equal(quest?.id, "chase_united_quest");

    const csr = matchCardConfig("Chase Sapphire Reserve", "CSR");
    assert.ok(csr);
    assert.equal(csr?.id, "chase_sapphire_reserve");

    const plat = matchCardConfig("Amex Platinum Card");
    assert.ok(plat);
    assert.equal(plat?.id, "amex_platinum");

    const cfu = matchCardConfig("Freedom Unlimited");
    assert.ok(cfu);
    assert.equal(cfu?.id, "chase_freedom_unlimited");

    const prime = matchCardConfig("Prime Visa", "Amazon Prime Rewards");
    assert.ok(prime);
    assert.equal(prime?.id, "chase_amazon_prime");

    // 2. Criteria Evaluation
    const diningRule = amexGold!.benefits.find((b) => b.id === "amex_gold_dining")!;
    assert.equal(
      transactionMatchesCriteria({ name: "Grubhub Order #1234", merchantName: "Grubhub" }, diningRule.criteria),
      true
    );
    assert.equal(
      transactionMatchesCriteria({ name: "Five Guys Burgers #432", merchantName: "Five Guys" }, diningRule.criteria),
      true
    );
    assert.equal(
      transactionMatchesCriteria({ name: "Home Depot Hardware", merchantName: "Home Depot" }, diningRule.criteria),
      false
    );

    // Exclusion of payments and transfers
    const rideshareRule = quest!.benefits.find((b) => b.id === "quest_rideshare")!;
    assert.equal(
      transactionMatchesCriteria(
        {
          name: "Payment - Thank You",
          categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        },
        rideshareRule.criteria
      ),
      false
    );
    assert.equal(
      transactionMatchesCriteria(
        {
          name: "Uber Trip",
          merchantName: "Uber",
          categoryDetailed: "TRAVEL_RIDESHARE",
        },
        rideshareRule.criteria
      ),
      true
    );

    // 3. Periodic Window Calculation
    const refDate = new Date("2026-10-15T12:00:00Z");
    const monthlyWindow = calculatePeriodWindow(diningRule, null, refDate);
    assert.equal(monthlyWindow.periodStart.toISOString().startsWith("2026-10-01"), true);
    assert.equal(monthlyWindow.periodEnd.toISOString().startsWith("2026-10-31"), true);

    const rideshareWindow = calculatePeriodWindow(rideshareRule, null, refDate);
    assert.equal(rideshareWindow.periodStart.toISOString().startsWith("2026-10-01"), true);
    assert.equal(rideshareWindow.periodEnd.toISOString().startsWith("2026-10-31"), true);

    // 4. Database Lifecycle & Incremental Evaluation
    // Use a dedicated user to avoid cross-test transaction interference
    const benefitsUser = await adapter.upsertUser({
      email: "benefits_tester@egopfm.local",
      name: "Benefits Tester",
    });

    const questAccId = "acc_test_united_quest";
    // Clean up any previous test artifacts
    await prisma.accountBenefitState.deleteMany({
      where: { accountId: questAccId },
    });
    await adapter.deleteTransactions([
      "tx_quest_uber",
      "tx_quest_payment",
      "tx_quest_waymo",
    ]);
    await prisma.account.deleteMany({
      where: { id: questAccId },
    });

    await adapter.saveAccounts([
      {
        id: questAccId,
        plaid_account_id: questAccId,
        user_id: benefitsUser.id,
        item_id: null,
        name: "Chase United Quest Card",
        official_name: "Chase United Quest Card",
        mask: "4892",
        type: "credit",
        subtype: "credit card",
        current_balance: 1450,
        available_balance: 8550,
        limit_amount: 10000,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    // Insert qualifying transactions (rideshare in current period)
    await adapter.upsertTransactions([
      {
        id: "tx_quest_uber",
        account_id: questAccId,
        amount: 8.0,
        date: "2026-10-01",
        authorized_date: null,
        name: "Uber Trip Help.uber.com",
        merchant_name: "Uber",
        category: "TRAVEL",
        category_detailed: "TRAVEL_RIDESHARE",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_quest_payment",
        account_id: questAccId,
        amount: -500.0,
        date: "2026-10-01",
        authorized_date: null,
        name: "Payment - Thank You",
        merchant_name: null,
        category: "LOAN_PAYMENTS",
        category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        pending: false,
        payment_channel: "other",
        iso_currency_code: "USD",
        notes: null,
      },
    ]);

    // Run evaluation via service layer
    const benefitsService = new BenefitsService(adapter);
    await benefitsService.evaluateAllUserBenefits(benefitsUser.id, refDate);

    // Verify dashboard data with whole dollar rounding
    const dash = await benefitsService.getEvaluatedBenefitsDashboard(benefitsUser.id, refDate);
    assert.ok(dash.cards.length >= 1);
    const cardData = dash.cards.find((c) => c.account.id === questAccId);
    assert.ok(cardData);
    assert.equal(cardData?.cardConfig.id, "chase_united_quest");

    // Rideshare credit: $8 limit, $8 spent -> completed
    const rideshareBenefit = cardData?.benefits.find((b) => b.rule.id === "quest_rideshare");
    assert.ok(rideshareBenefit);
    assert.equal(rideshareBenefit?.spentAmountRounded, 8);
    assert.equal(rideshareBenefit?.limitRounded, 8);
    assert.equal(rideshareBenefit?.status, "completed");
    assert.equal(rideshareBenefit?.percentage, 100);
    assert.deepEqual(rideshareBenefit?.matchingTransactionIds, ["tx_quest_uber"]);
    assert.equal(rideshareBenefit?.matchingTransactions?.length, 1);
    assert.equal(rideshareBenefit?.matchingTransactions?.[0].id, "tx_quest_uber");
    assert.equal(rideshareBenefit?.matchingTransactions?.[0].name, "Uber Trip Help.uber.com");
    assert.equal(rideshareBenefit?.matchingTransactions?.[0].amount, 8.0);

    // Incremental cursor check: add a new transaction and re-evaluate
    await adapter.upsertTransactions([
      {
        id: "tx_quest_waymo",
        account_id: questAccId,
        amount: 12.5,
        date: "2026-10-02",
        authorized_date: null,
        name: "Waymo Ride San Francisco",
        merchant_name: "Waymo",
        category: "TRAVEL",
        category_detailed: "TRAVEL_RIDESHARE",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
    ]);

    await benefitsService.evaluateAllUserBenefits(benefitsUser.id, refDate);
    const dash2 = await benefitsService.getEvaluatedBenefitsDashboard(benefitsUser.id, refDate);
    const cardData2 = dash2.cards.find((c) => c.account.id === questAccId);
    const rideshareBenefit2 = cardData2?.benefits.find((b) => b.rule.id === "quest_rideshare");

    // $8 + $12.5 = $20.5 -> capped at $8 limit (still completed)
    assert.equal(rideshareBenefit2?.spentAmountRounded, 8);
    assert.equal(rideshareBenefit2?.lastTransactionDateApplied, "2026-10-02");

    // Clean up
    await prisma.accountBenefitState.deleteMany({
      where: { accountId: questAccId },
    });
    await adapter.deleteTransactions([
      "tx_quest_flight",
      "tx_quest_apple",
      "tx_quest_payment",
      "tx_quest_target",
    ]);
    await prisma.account.deleteMany({
      where: { id: questAccId },
    });
  });

  await t.test("Seed Sample Override Accounts & Automatic Benefits Evaluation", async () => {
    const ovrUser = await adapter.upsertUser({
      email: "override_tester@egopfm.local",
      name: "Override Tester",
    });

    const result = await seedPlaidOverrideAccounts(SAMPLE_OVERRIDE_ACCOUNTS, ovrUser.id);
    assert.equal(result.accountsCount, 2);
    assert.equal(result.transactionsCount, 24);

    const accounts = await adapter.getAccounts({ userId: ovrUser.id });
    assert.equal(accounts.length, 2);

    const platAcc = accounts.find((a) => a.mask === "1001");
    const goldAcc = accounts.find((a) => a.mask === "2002");
    assert.ok(platAcc, "Platinum account exists");
    assert.ok(goldAcc, "Gold account exists");
    assert.equal(platAcc?.current_balance, 1842.67);
    assert.equal(goldAcc?.current_balance, 967.21);

    const benefitsService = new BenefitsService(adapter);
    const dash = await benefitsService.getEvaluatedBenefitsDashboard(ovrUser.id);
    assert.equal(dash.cards.length, 2);

    const platCard = dash.cards.find((c) => c.account.mask === "1001");
    const goldCard = dash.cards.find((c) => c.account.mask === "2002");
    assert.ok(platCard, "Amex Platinum card matched in benefits dashboard");
    assert.ok(goldCard, "Amex Gold card matched in benefits dashboard");

    // Amex Platinum: check airline fee credit ($200 yearly limit, has Delta and United flight txs)
    const airlineBenefit = platCard?.benefits.find((b) => b.rule.id === "amex_plat_airline_fee");
    assert.ok(airlineBenefit, "Airline fee credit evaluated");
    assert.ok(airlineBenefit!.spentAmount > 0, "Airline spend tracked");

    // Amex Platinum: check digital entertainment credit (monthly credit)
    const platDigitalBenefit = platCard?.benefits.find((b) => b.rule.id === "amex_plat_digital_entertainment");
    assert.ok(platDigitalBenefit, "Platinum digital entertainment benefit evaluated");

    // Amex Gold: check dining credit
    const goldDining = goldCard?.benefits.find((b) => b.rule.id === "amex_gold_dining");
    assert.ok(goldDining, "Gold dining credit evaluated");

    // Verify previous benefits and completion status
    assert.ok(platCard!.previousBenefits.length > 0, "Platinum previous benefits calculated");
    assert.ok(goldCard!.previousBenefits.length > 0, "Gold previous benefits calculated");

    // Clean up
    await prisma.accountBenefitState.deleteMany({
      where: { accountId: { in: [platAcc!.id, goldAcc!.id] } },
    });
    await prisma.transaction.deleteMany({
      where: { accountId: { in: [platAcc!.id, goldAcc!.id] } },
    });
    await prisma.account.deleteMany({
      where: { userId: ovrUser.id },
    });
    await prisma.plaidLink.deleteMany({
      where: { userId: ovrUser.id },
    });
  });

  await t.test("Plaid Diamond Test Card & Benefits Evaluation (Local Docker Postgres)", async () => {
    // 1. In non-prod environment (default), test cards are included and matched
    const matched = matchCardConfig("Plaid Credit Card", "Plaid Diamond 12.5% APR Interest Credit Card");
    assert.ok(matched, "Plaid Diamond test card config matched in non-prod");
    assert.equal(matched?.id, "plaid_diamond");
    assert.equal(matched?.benefits.length, 12);

    const welcomeTestMatched = matchCardConfig("Plaid Welcome Rewards Test Card");
    assert.ok(welcomeTestMatched, "Plaid Welcome Rewards Test Card matched in non-prod");
    assert.equal(welcomeTestMatched?.id, "plaid_welcome_test");

    const starterTestMatched = matchCardConfig("Plaid Starter Rewards Test Card");
    assert.ok(starterTestMatched, "Plaid Starter Rewards Test Card matched in non-prod");
    assert.equal(starterTestMatched?.id, "plaid_starter_test");

    // 2. In prod Vercel (VERCEL_ENV=production), test card is strictly excluded
    const origEnv = process.env.VERCEL_ENV;
    try {
      process.env.VERCEL_ENV = "production";
      const prodMatched = matchCardConfig("Plaid Credit Card", "Plaid Diamond 12.5% APR Interest Credit Card");
      assert.equal(prodMatched, null, "Plaid Diamond test card must be excluded in production Vercel");
    } finally {
      process.env.VERCEL_ENV = origEnv;
    }

    // 3. Evaluate benefits for demo user in local Docker PostgreSQL instance if present
    const demoUser = await adapter.getUserByEmail("demo@egopfm.local");
    if (demoUser) {
      const benefitsService = new BenefitsService(adapter);
      const referenceDate = new Date("2026-10-15T00:00:00Z");
      await benefitsService.evaluateAllUserBenefits(demoUser.id, referenceDate);
      const dash = await benefitsService.getEvaluatedBenefitsDashboard(demoUser.id, referenceDate);

      const diamondCard = dash.cards.find((c) => c.cardConfig.id === "plaid_diamond");
      if (diamondCard) {
        assert.ok(diamondCard.totalRealizedRounded > 0, "Plaid Diamond has realized benefits");

        // Touchstone Climbing monthly fitness credit ($50 limit, $79 spent -> completed)
        const fitnessBenefit = diamondCard.benefits.find((b) => b.rule.id === "plaid_diamond_fitness");
        assert.ok(fitnessBenefit, "Fitness benefit evaluated");
        assert.equal(fitnessBenefit?.status, "completed");
        assert.equal(fitnessBenefit?.limitRounded, 50);

        // United Airlines monthly flight credit ($100 limit)
        const flightBenefit = diamondCard.benefits.find((b) => b.rule.id === "plaid_diamond_flights");
        assert.ok(flightBenefit, "Flight benefit evaluated");

        // Annual milestone ($15,000 spend)
        const milestoneBenefit = diamondCard.benefits.find((b) => b.rule.id === "plaid_diamond_spend_threshold");
        assert.ok(milestoneBenefit, "Milestone benefit evaluated");
        assert.equal(milestoneBenefit?.status, "completed");

        // Historical cycles evaluated
        assert.ok(diamondCard.previousBenefits.length > 0, "Previous benefit cycles evaluated");

        // Expiring soon filtering down matches count displayed
        const { filterCardBenefits, computeBenefitStatusCounts } = await import("../lib/benefits/filters");
        const expiringCounts = computeBenefitStatusCounts({
          cards: dash.cards,
          selectedCardId: "all",
          benefitTypeFilter: "all",
        });
        assert.equal(expiringCounts.expiring, dash.expiringThisMonthCount, "expiring count matches expiringThisMonthCount");

        const filteredExpiring = filterCardBenefits({
          cards: dash.cards,
          selectedCardId: "all",
          benefitTypeFilter: "all",
          benefitStatusFilter: "expiring",
        });
        const totalExpiringPerks = filteredExpiring.reduce((sum, c) => sum + c.benefits.length, 0);
        assert.equal(totalExpiringPerks, dash.expiringThisMonthCount, "filtered expiring perks count matches displayed count");
        assert.equal(totalExpiringPerks, 2, "exactly 2 active monthly benefits expiring within 30 days");
      }
    }

    // 4. Validate welcome offer eligibility states (active, completed, ineligible) in PostgreSQL
    const welcomePgUser = await adapter.upsertUser({
      email: "welcome_pg_tester@egopfm.local",
      name: "Welcome PG Tester",
    });
    const testAccIds = [
      "acc_pg_welcome_active",
      "acc_pg_welcome_completed",
      "acc_pg_welcome_ineligible",
    ];
    await prisma.accountBenefitPeriodSnapshot.deleteMany({ where: { accountId: { in: testAccIds } } });
    await prisma.accountBenefitState.deleteMany({ where: { accountId: { in: testAccIds } } });
    await prisma.transaction.deleteMany({ where: { accountId: { in: testAccIds } } });
    await prisma.account.deleteMany({ where: { id: { in: testAccIds } } });

    await adapter.saveAccounts([
      {
        id: "acc_pg_welcome_active",
        plaid_account_id: "acc_pg_welcome_active",
        user_id: welcomePgUser.id,
        item_id: null,
        name: "Plaid Welcome Rewards Test Card",
        official_name: "Plaid Welcome Rewards Test Card",
        mask: "7001",
        type: "credit",
        subtype: "credit card",
        current_balance: 1500,
        available_balance: 13500,
        limit_amount: 15000,
        iso_currency_code: "USD",
        color_gradient: null,
      },
      {
        id: "acc_pg_welcome_completed",
        plaid_account_id: "acc_pg_welcome_completed",
        user_id: welcomePgUser.id,
        item_id: null,
        name: "Plaid Starter Rewards Test Card",
        official_name: "Plaid Starter Rewards Test Card",
        mask: "7002",
        type: "credit",
        subtype: "credit card",
        current_balance: 600,
        available_balance: 4400,
        limit_amount: 5000,
        iso_currency_code: "USD",
        color_gradient: null,
      },
      {
        id: "acc_pg_welcome_ineligible",
        plaid_account_id: "acc_pg_welcome_ineligible",
        user_id: welcomePgUser.id,
        item_id: null,
        name: "Plaid Welcome Rewards Test Card",
        official_name: "Plaid Welcome Rewards Test Card",
        mask: "7003",
        type: "credit",
        subtype: "credit card",
        current_balance: 400,
        available_balance: 14600,
        limit_amount: 15000,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    const pgNow = new Date();
    const daysAgoIso = (days: number) => {
      const d = new Date(pgNow.getTime() - days * 24 * 60 * 60 * 1000);
      return d.toISOString().split("T")[0];
    };

    await adapter.upsertTransactions([
      {
        id: "tx_pg_w_active",
        account_id: "acc_pg_welcome_active",
        amount: 1500,
        date: daysAgoIso(5),
        authorized_date: null,
        name: "Flight Booking",
        merchant_name: "United",
        category: "TRAVEL",
        category_detailed: "TRAVEL_FLIGHTS",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_pg_w_completed",
        account_id: "acc_pg_welcome_completed",
        amount: 600,
        date: daysAgoIso(4),
        authorized_date: null,
        name: "Electronics Purchase",
        merchant_name: "Best Buy",
        category: "SHOPPING",
        category_detailed: "SHOPPING_ELECTRONICS",
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_pg_w_ineligible",
        account_id: "acc_pg_welcome_ineligible",
        amount: 400,
        date: daysAgoIso(75), // >= 60d pre-link history (Plaid Trial window)
        authorized_date: null,
        name: "Old Restaurant",
        merchant_name: "Bistro",
        category: "FOOD_AND_DRINK",
        category_detailed: "FOOD_AND_DRINK_RESTAURANT",
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
      },
    ]);

    const pgBenefitsService = new BenefitsService(adapter);
    await pgBenefitsService.checkAndReloadUserBenefits(welcomePgUser.id, pgNow);

    const activeRow = await adapter.getAccountBenefitState("acc_pg_welcome_active", "plaid_welcome_test_bonus");
    const completedRow = await adapter.getAccountBenefitState("acc_pg_welcome_completed", "plaid_starter_welcome_bonus");
    const ineligibleRow = await adapter.getAccountBenefitState("acc_pg_welcome_ineligible", "plaid_welcome_test_bonus");

    assert.equal(activeRow?.status, "active");
    assert.equal(completedRow?.status, "completed");
    assert.equal(ineligibleRow?.status, "ineligible");

    const reloadCheck = await pgBenefitsService.checkUserBenefitsNeedReload(welcomePgUser.id, pgNow);
    assert.equal(reloadCheck.accountsToReload.some((a) => a.id === "acc_pg_welcome_ineligible"), false);
    assert.equal(reloadCheck.accountsToReload.some((a) => a.id === "acc_pg_welcome_completed"), false);

    const pgDash = await pgBenefitsService.getEvaluatedBenefitsDashboard(welcomePgUser.id, pgNow);
    const pgIneligibleCard = pgDash.cards.find((c) => c.account.id === "acc_pg_welcome_ineligible");
    assert.equal(pgIneligibleCard?.benefits.length, 0);
    assert.equal(pgIneligibleCard?.previousBenefits.length, 0);

    await prisma.accountBenefitPeriodSnapshot.deleteMany({ where: { accountId: { in: testAccIds } } });
    await prisma.accountBenefitState.deleteMany({ where: { accountId: { in: testAccIds } } });
    await prisma.transaction.deleteMany({ where: { accountId: { in: testAccIds } } });
    await prisma.account.deleteMany({ where: { id: { in: testAccIds } } });
  });

  await t.test("Bills Lifecycle: payment guessing heuristic and user overrides (PostgreSQL)", async () => {
    const billsService = new BillsService(adapter);
    screenCache.invalidateScreenPrefix(testUser.id, "bills:");

    await adapter.savePlaidLink({
      id: "link_test_pg_bills",
      item_id: "item_test_pg_bills",
      access_token: "tok_test_pg_bills",
      institution_id: "ins_test_pg",
      institution_name: "Test Bank",
      sync_cursor: null,
      status: "good",
      user_id: testUser.id,
    });

    // 1. Setup a test credit card account for testUser
    await adapter.saveAccounts([
      {
        id: "acc_pg_test_bill_cc",
        plaid_account_id: "acc_pg_test_bill_cc",
        user_id: testUser.id,
        item_id: "link_test_pg_bills",
        name: "Test Rewards Card",
        official_name: "Test Titanium Rewards Credit Card",
        mask: "8888",
        type: "credit",
        subtype: "credit card",
        current_balance: 750.0,
        available_balance: 4250.0,
        limit_amount: 5000.0,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    // 2. Clear any prior test bills or transactions
    await adapter.deleteBill("pg_test_bill_1", testUser.id);
    await adapter.deleteTransactions(["tx_pg_bill_payment_1"]);

    // 3. Upsert a bill with isPaid: false, isPaidOverridden: false and statement metadata
    const bill = await adapter.upsertBill({
      id: "pg_test_bill_1",
      userId: testUser.id,
      accountId: "acc_pg_test_bill_cc",
      name: "Test Titanium Rewards",
      statementAmount: 750.0,
      minimumAmountDue: 25.0,
      dueDate: "2026-10-15",
      statementDate: "2026-09-15",
      source: "plaid_liability",
      isFinalized: true,
      isPaid: false,
      isPaidOverridden: false,
    });
    assert.equal(bill.isPaid, false);
    assert.equal(bill.isPaidOverridden, false);
    assert.equal(bill.statementDate, "2026-09-15");
    assert.equal(bill.source, "plaid_liability");
    assert.equal(bill.isFinalized, true);

    // Verify raw database persistence of statement metadata on the bill
    const fetchedBill = await adapter.getBill("pg_test_bill_1", testUser.id);
    assert.ok(fetchedBill);
    assert.equal(fetchedBill.statementDate, "2026-09-15");
    assert.equal(fetchedBill.source, "plaid_liability");
    assert.equal(fetchedBill.isFinalized, true);

    // Without a payment transaction, getBillsCalendar returns isPaid: false
    const calBefore = await billsService.getBillsCalendar(testUser.id, "2026-10", new Date("2026-10-15T00:00:00Z"));
    const billBefore = calBefore.bills.find((b) => b.id === "pg_test_bill_1");
    assert.ok(billBefore);
    assert.equal(billBefore.isPaid, false);
    assert.equal(billBefore.isGuessedPaid, false);

    // 4. Insert an auto-pay payment transaction into PostgreSQL for this account
    await adapter.upsertTransactions([
      {
        id: "tx_pg_bill_payment_1",
        account_id: "acc_pg_test_bill_cc",
        amount: 750.0,
        date: "2026-10-18",
        authorized_date: null,
        name: "AUTOMATIC PAYMENT - THANK",
        merchant_name: null,
        category: "LOAN_PAYMENTS",
        category_detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
    ]);

    // 5. getBillsCalendar should now automatically guess that the bill was paid
    screenCache.invalidateScreenPrefix(testUser.id, "bills:");
    const calAfter = await billsService.getBillsCalendar(testUser.id, "2026-10", new Date("2026-10-15T00:00:00Z"));
    const billAfter = calAfter.bills.find((b) => b.id === "pg_test_bill_1");
    assert.ok(billAfter);
    assert.equal(billAfter.isPaid, true);
    assert.equal(billAfter.isGuessedPaid, true);
    assert.equal(billAfter.paidDate, "2026-10-18");
    assert.equal(billAfter.status, "paid");
    assert.deepEqual(billAfter.paidTransactionIds, ["tx_pg_bill_payment_1"]);
    assert.equal(billAfter.paidTransactions?.length, 1);
    assert.equal(billAfter.paidTransactions?.[0].id, "tx_pg_bill_payment_1");

    // 6. User manually overrides the bill as UNPAID via markBillPaid
    const markedUnpaid = await billsService.markBillPaid(testUser.id, "pg_test_bill_1", false);
    assert.equal(markedUnpaid.isPaid, false);
    assert.equal(markedUnpaid.isPaidOverridden, true);
    assert.deepEqual(markedUnpaid.paidTransactionIds, []);

    // 7. Verify the user's manual override persists and suppresses auto-guessing
    const calOverridden = await billsService.getBillsCalendar(testUser.id, "2026-10", new Date("2026-10-15T00:00:00Z"));
    const billOverridden = calOverridden.bills.find((b) => b.id === "pg_test_bill_1");
    assert.ok(billOverridden);
    assert.equal(billOverridden.isPaid, false);
    assert.equal(billOverridden.isPaidOverridden, true);
    assert.equal(billOverridden.isGuessedPaid, false);
    assert.deepEqual(billOverridden.paidTransactionIds, []);
    assert.equal(billOverridden.paidTransactions?.length, 0);
    assert.notEqual(billOverridden.status, "paid");

    // 8. User manually marks the bill as PAID with explicit linked transaction
    const markedPaid = await billsService.markBillPaid(testUser.id, "pg_test_bill_1", true, "2026-10-20", true, ["tx_pg_bill_payment_1"]);
    assert.equal(markedPaid.isPaid, true);
    assert.equal(markedPaid.paidDate, "2026-10-20");
    assert.equal(markedPaid.isPaidOverridden, true);
    assert.deepEqual(markedPaid.paidTransactionIds, ["tx_pg_bill_payment_1"]);

    const calPaidOverride = await billsService.getBillsCalendar(testUser.id, "2026-10", new Date("2026-10-15T00:00:00Z"));
    const billPaidOverride = calPaidOverride.bills.find((b) => b.id === "pg_test_bill_1");
    assert.ok(billPaidOverride);
    assert.equal(billPaidOverride.isPaid, true);
    assert.equal(billPaidOverride.paidDate, "2026-10-20");
    assert.deepEqual(billPaidOverride.paidTransactionIds, ["tx_pg_bill_payment_1"]);
    assert.equal(billPaidOverride.paidTransactions?.length, 1);

    // 9. User marks paid without transaction (nullable)
    const markedNullable = await billsService.markBillPaid(testUser.id, "pg_test_bill_1", true, "2026-10-21", true, []);
    assert.equal(markedNullable.isPaid, true);
    assert.deepEqual(markedNullable.paidTransactionIds, []);

    const calNullable = await billsService.getBillsCalendar(testUser.id, "2026-10", new Date("2026-10-15T00:00:00Z"));
    const billNullable = calNullable.bills.find((b) => b.id === "pg_test_bill_1");
    assert.ok(billNullable);
    assert.equal(billNullable.isPaid, true);
    assert.deepEqual(billNullable.paidTransactionIds, []);
    assert.equal(billNullable.paidTransactions?.length, 0);

    // 10. User manually adjusts due date override
    const updatedDue = await billsService.updateBillDueDate(testUser.id, "pg_test_bill_1", "2026-10-28");
    assert.equal(updatedDue.dueDate, "2026-10-28");
    assert.equal(updatedDue.isDueDateOverridden, true);

    const calAfterDueUpdate = await billsService.getBillsCalendar(testUser.id, "2026-10", new Date("2026-10-15T00:00:00Z"));
    const billAfterDueUpdate = calAfterDueUpdate.bills.find((b) => b.id === "pg_test_bill_1");
    assert.ok(billAfterDueUpdate);
    assert.equal(billAfterDueUpdate.dueDate, "2026-10-28");
    assert.equal(billAfterDueUpdate.isDueDateOverridden, true);

    // Cleanup
    await adapter.deleteBill("pg_test_bill_1", testUser.id);
    await adapter.deleteTransactions(["tx_pg_bill_payment_1"]);
  });

  await t.test("Account renaming: updates database and writes through screenCache (PostgreSQL)", async () => {
    // 1. Rename account in PostgreSQL
    const renamed = await adapter.updateAccountName("acc_pg_test_bill_cc", testUser.id, "Renamed Chase Sapphire Card");
    assert.equal(renamed.name, "Renamed Chase Sapphire Card");
    assert.equal(renamed.official_name, "Renamed Chase Sapphire Card");

    // 2. Verify account is persisted in PostgreSQL
    const fetched = await adapter.getAccount("acc_pg_test_bill_cc", testUser.id);
    assert.ok(fetched);
    assert.equal(fetched.name, "Renamed Chase Sapphire Card");
    assert.equal(fetched.official_name, "Renamed Chase Sapphire Card");

    // 3. Test that subsequent saveAccounts (simulating Plaid balance refresh) preserves the custom name
    const refreshedPlaidAccount: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_pg_test_bill_cc",
      plaid_account_id: "acc_pg_test_bill_cc",
      user_id: testUser.id,
      item_id: "link_test_pg_bills",
      name: "Chase Sapphire Preferred", // Raw Plaid name
      official_name: "Chase Sapphire Preferred Credit Card", // Raw Plaid official name
      mask: "9988",
      type: "credit",
      subtype: "credit card",
      current_balance: 999.99, // Updated balance
      available_balance: 9000.01,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
    };
    await adapter.saveAccounts([refreshedPlaidAccount]);

    const postSync = await adapter.getAccount("acc_pg_test_bill_cc", testUser.id);
    assert.ok(postSync);
    // Custom name and official name must be preserved
    assert.equal(postSync.name, "Renamed Chase Sapphire Card");
    assert.equal(postSync.official_name, "Renamed Chase Sapphire Card");
    // Balance must be updated
    assert.equal(postSync.current_balance, 999.99);

    // Revert account name
    await adapter.updateAccountName("acc_pg_test_bill_cc", testUser.id, "Chase Sapphire Preferred");
  });

  await t.test("Account next_payment_due_date: persists and retrieves liabilities due date", async () => {
    const accWithDueDate: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_pg_test_liabilities_due",
      plaid_account_id: "acc_pg_test_liabilities_due",
      user_id: testUser.id,
      item_id: "link_test_pg_bills",
      name: "United Quest Card",
      official_name: "Chase United Quest Card",
      mask: "4321",
      type: "credit",
      subtype: "credit card",
      current_balance: 1450.0,
      available_balance: 8550.0,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      next_payment_due_date: "2026-11-14",
    };

    await adapter.saveAccounts([accWithDueDate]);
    const fetched = await adapter.getAccount("acc_pg_test_liabilities_due", testUser.id);
    assert.ok(fetched);
    assert.equal(fetched.next_payment_due_date, "2026-11-14");

    // Updating balances without overriding due date preserves next_payment_due_date
    await adapter.saveAccounts([
      {
        ...accWithDueDate,
        current_balance: 1550.0,
        next_payment_due_date: undefined,
      },
    ]);
    const updated = await adapter.getAccount("acc_pg_test_liabilities_due", testUser.id);
    assert.equal(updated?.current_balance, 1550.0);
    assert.equal(updated?.next_payment_due_date, "2026-11-14");
  });

  await t.test("Account liability fields: persists and retrieves next_payment_amount, last_payment_amount, last_payment_date, and minimum_payment_amount", async () => {
    const accWithLiabilityFields: Omit<Account, "created_at" | "updated_at"> = {
      id: "acc_pg_test_liability_data",
      plaid_account_id: "acc_pg_test_liability_data",
      user_id: testUser.id,
      item_id: "link_test_pg_bills",
      name: "United Quest Card",
      official_name: "Chase United Quest Card",
      mask: "5432",
      type: "credit",
      subtype: "credit card",
      current_balance: 1450.0,
      available_balance: 8550.0,
      limit_amount: 10000,
      iso_currency_code: "USD",
      color_gradient: null,
      next_payment_due_date: "2026-11-14",
      next_payment_amount: 1450.0,
      last_payment_amount: 120.0,
      last_payment_date: "2026-10-15",
      minimum_payment_amount: 35.0,
    };

    await adapter.saveAccounts([accWithLiabilityFields]);
    const fetched = await adapter.getAccount("acc_pg_test_liability_data", testUser.id);
    assert.ok(fetched);
    assert.equal(fetched.next_payment_due_date, "2026-11-14");
    assert.equal(fetched.next_payment_amount, 1450.0);
    assert.equal(fetched.last_payment_amount, 120.0);
    assert.equal(fetched.last_payment_date, "2026-10-15");
    assert.equal(fetched.minimum_payment_amount, 35.0);

    // Updating account preserves liability fields when not provided
    await adapter.saveAccounts([
      {
        ...accWithLiabilityFields,
        current_balance: 1550.0,
        next_payment_amount: undefined,
        minimum_payment_amount: undefined,
      },
    ]);
    const updated = await adapter.getAccount("acc_pg_test_liability_data", testUser.id);
    assert.equal(updated?.current_balance, 1550.0);
    assert.equal(updated?.next_payment_amount, 1450.0);
    assert.equal(updated?.minimum_payment_amount, 35.0);

    // Overwriting liability fields updates them
    await adapter.saveAccounts([
      {
        ...accWithLiabilityFields,
        next_payment_amount: 500.0,
        minimum_payment_amount: 25.0,
        last_payment_amount: 75.0,
        last_payment_date: "2026-11-01",
      },
    ]);
    const overwritten = await adapter.getAccount("acc_pg_test_liability_data", testUser.id);
    assert.equal(overwritten?.next_payment_amount, 500.0);
    assert.equal(overwritten?.minimum_payment_amount, 25.0);
    assert.equal(overwritten?.last_payment_amount, 75.0);
    assert.equal(overwritten?.last_payment_date, "2026-11-01");
  });
});

