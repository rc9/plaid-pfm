import test from "node:test";
import assert from "node:assert/strict";
import { PrismaPostgresAdapter } from "../src/lib/db/prisma-postgres";
import { Account, Transaction } from "../src/lib/db/types";
import { seedDemoData, seedPlaidOverrideAccounts, SAMPLE_OVERRIDE_ACCOUNTS } from "../src/lib/mock-data";
import { getCategoryMeta } from "../src/lib/categories";
import { matchCardConfig, PRIORITIZED_CARD_CONFIGS } from "../src/lib/benefits/config";
import {
  calculatePeriodWindow,
  transactionMatchesCriteria,
} from "../src/lib/benefits/evaluator";
import { BenefitsService } from "../src/services";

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
      client_id: "client_byok_test",
      user_id: testUser.id,
    });

    assert.equal(saved.id, "item_test_pg_1");
    assert.equal(saved.item_id, "plaid_id_pg_1");
    assert.equal(saved.institution_name, "Test Bank PG");
    assert.equal(saved.client_id, "client_byok_test");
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

    // Verify stats also respect heuristic
    const statsHeuristics = await adapter.getTransactionStats({ userId: testUser.id });
    assert.equal(statsHeuristics.totalSpend, 130.5);
    assert.equal(statsHeuristics.totalIncome, 6300);
    assert.equal(statsHeuristics.netCashflow, 6169.5);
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
    assert.equal(amexGold?.benefits.length, 3);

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
      transactionMatchesCriteria({ name: "Shake Shack New York", merchantName: "Shake Shack" }, diningRule.criteria),
      true
    );
    assert.equal(
      transactionMatchesCriteria({ name: "Home Depot Hardware", merchantName: "Home Depot" }, diningRule.criteria),
      false
    );

    // Exclusion of payments and transfers
    const pqpRule = quest!.benefits.find((b) => b.id === "quest_pqp_bonus")!;
    assert.equal(
      transactionMatchesCriteria(
        {
          name: "Payment - Thank You",
          categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        },
        pqpRule.criteria
      ),
      false
    );
    assert.equal(
      transactionMatchesCriteria(
        {
          name: "Apple Store Purchase",
          merchantName: "Apple",
          categoryDetailed: "GENERAL_MERCHANDISE_ELECTRONICS",
        },
        pqpRule.criteria
      ),
      true
    );

    // 3. Periodic Window Calculation
    const refDate = new Date("2026-10-15T12:00:00Z");
    const monthlyWindow = calculatePeriodWindow(diningRule, null, refDate);
    assert.equal(monthlyWindow.periodStart.toISOString().startsWith("2026-10-01"), true);
    assert.equal(monthlyWindow.periodEnd.toISOString().startsWith("2026-10-31"), true);

    const signupRule = quest!.benefits.find((b) => b.id === "quest_welcome_bonus")!;
    const signupWindow = calculatePeriodWindow(signupRule, new Date("2026-08-01T00:00:00Z"), refDate);
    assert.equal(signupWindow.periodStart.toISOString().startsWith("2026-08-01"), true);
    // 90 days after Aug 1 is in late Oct / Nov
    assert.ok(signupWindow.periodEnd.getTime() > signupWindow.periodStart.getTime());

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
      "tx_quest_flight",
      "tx_quest_apple",
      "tx_quest_payment",
      "tx_quest_target",
    ]);
    await prisma.account.deleteMany({
      where: { id: questAccId },
    });

    await adapter.saveAccounts([
      {
        id: questAccId,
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

    // Insert qualifying transactions
    await adapter.upsertTransactions([
      {
        id: "tx_quest_flight",
        account_id: questAccId,
        amount: 125.0,
        date: "2026-09-14",
        authorized_date: null,
        name: "United Airlines 016248",
        merchant_name: "United Airlines",
        category: "TRAVEL",
        category_detailed: "TRAVEL_FLIGHTS",
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_quest_apple",
        account_id: questAccId,
        amount: 199.5,
        date: "2026-09-28",
        authorized_date: null,
        name: "Apple Store Hardware",
        merchant_name: "Apple",
        category: "GENERAL_MERCHANDISE",
        category_detailed: "GENERAL_MERCHANDISE_ELECTRONICS",
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
      },
      {
        id: "tx_quest_payment",
        account_id: questAccId,
        amount: -500.0,
        date: "2026-09-29",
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
    await benefitsService.evaluateAllUserBenefits(benefitsUser.id);

    // Verify dashboard data with whole dollar rounding
    const dash = await benefitsService.getEvaluatedBenefitsDashboard(benefitsUser.id);
    assert.ok(dash.cards.length >= 1);
    const cardData = dash.cards.find((c) => c.account.id === questAccId);
    assert.ok(cardData);
    assert.equal(cardData?.cardConfig.id, "chase_united_quest");

    // Flight credit: $125 limit, 125 spent
    const flightBenefit = cardData?.benefits.find((b) => b.rule.id === "quest_flight_credit");
    assert.ok(flightBenefit);
    assert.equal(flightBenefit?.spentAmountRounded, 125);
    assert.equal(flightBenefit?.limitRounded, 125);
    assert.equal(flightBenefit?.status, "completed");
    assert.equal(flightBenefit?.percentage, 100);

    // Spend threshold: $125 + $199.5 = $324.5 -> rounded $325 (excludes payment)
    const pqpBenefit = cardData?.benefits.find((b) => b.rule.id === "quest_pqp_bonus");
    assert.ok(pqpBenefit);
    assert.equal(pqpBenefit?.spentAmountRounded, 325);
    assert.equal(pqpBenefit?.limitRounded, 12000);
    assert.equal(pqpBenefit?.status, "active");

    // Incremental cursor check: add a new transaction and re-evaluate
    await adapter.upsertTransactions([
      {
        id: "tx_quest_target",
        account_id: questAccId,
        amount: 75.5,
        date: "2026-10-02",
        authorized_date: null,
        name: "Target Superstore",
        merchant_name: "Target",
        category: "GENERAL_MERCHANDISE",
        category_detailed: "GENERAL_MERCHANDISE_SUPERSTORES",
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
      },
    ]);

    await benefitsService.evaluateAllUserBenefits(benefitsUser.id);
    const dash2 = await benefitsService.getEvaluatedBenefitsDashboard(benefitsUser.id);
    const cardData2 = dash2.cards.find((c) => c.account.id === questAccId);
    const pqpBenefit2 = cardData2?.benefits.find((b) => b.rule.id === "quest_pqp_bonus");

    // $324.5 + $75.5 = $400.0 -> rounded $400
    assert.equal(pqpBenefit2?.spentAmountRounded, 400);
    assert.equal(pqpBenefit2?.lastTransactionDateApplied, "2026-10-02");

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

    // Amex Platinum: check Uber Cash (has Uber ride in Oct 2026)
    const platUberBenefit = platCard?.benefits.find((b) => b.rule.id === "amex_plat_uber");
    assert.ok(platUberBenefit, "Platinum Uber benefit evaluated");
    assert.ok(platUberBenefit!.spentAmount > 0, "Uber spend in current month tracked");

    // Amex Gold: check dining credit (Shake Shack tx on Sept 29, or signup bonus)
    const goldWelcome = goldCard?.benefits.find((b) => b.rule.type === "signup_bonus");
    assert.ok(goldWelcome, "Gold signup bonus evaluated");
    assert.ok(goldWelcome!.spentAmount > 0, "Gold signup bonus spend accumulated");

    // Verify previous benefits and completion status
    assert.ok(platCard!.previousBenefits.length > 0, "Platinum previous benefits calculated");
    assert.ok(goldCard!.previousBenefits.length > 0, "Gold previous benefits calculated");

    // Amex Gold has Shake Shack on Sept 29, 2026 ($52.41 >= $10 limit) -> Sep 2026 dining credit completed
    const goldSepDining = goldCard!.previousBenefits.find(
      (b) => b.rule.id === "amex_gold_dining" && b.periodLabel?.includes("Sep 2026")
    );
    assert.ok(goldSepDining, "Gold Sep 2026 dining credit exists in previous benefits");
    assert.equal(goldSepDining?.status, "completed");
    assert.equal(goldSepDining?.percentage, 100);

    // Amex Platinum Uber has rides in past months (e.g. Aug, Jul, Jun, Apr)
    const platPastUber = platCard!.previousBenefits.filter((b) => b.rule.id === "amex_plat_uber");
    assert.ok(platPastUber.length >= 4, "Platinum has past Uber benefit cycles");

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
});
