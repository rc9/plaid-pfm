import { db } from "./db";
import { Account, Transaction, PlaidLink, User } from "./db/types";

export async function seedDemoData(force: boolean = false, userId?: string): Promise<User> {
  await db.init();

  let user: User;
  if (userId) {
    const existing = await db.getUserById(userId);
    if (!existing) throw new Error(`User not found: ${userId}`);
    user = existing;
  } else {
    user = await db.upsertUser({
      email: "demo@egopfm.local",
      name: "Demo Investor",
    });
  }
  const targetUserId = user.id;

  const existingLinks = await db.getPlaidLinks(targetUserId);
  const existingAccounts = await db.getAccounts({ userId: targetUserId });
  const hasCompletePortfolio = existingAccounts.some(
    (a) => a.type === "investment" || a.type === "loan"
  );

  // If already seeded with full portfolio and not forced, skip
  if (!force && existingLinks.length > 0 && hasCompletePortfolio) {
    return user;
  }

  const demoLink: Omit<PlaidLink, "created_at" | "updated_at"> = {
    id: `item_demo_${targetUserId}`,
    item_id: `demo_item_${targetUserId}`,
    access_token: "access-demo-token",
    institution_id: "ins_demo_ego",
    institution_name: "Premier Financial Portfolio (Demo)",
    sync_cursor: "cursor_demo_complete",
    status: "good",
    user_id: targetUserId,
  };

  await db.savePlaidLink(demoLink);

  const rawDemoAccounts = [
    // 1. CASH & DEPOSITORY ASSETS
    {
      id: "acc_checking",
      item_id: demoLink.id,
      name: "Chase Total Checking",
      official_name: "JPMorgan Chase Premier Platinum Checking",
      mask: "6621",
      type: "depository",
      subtype: "checking",
      current_balance: 14500.0,
      available_balance: 14500.0,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-emerald-400 via-teal-500 to-cyan-600",
    },
    {
      id: "acc_marcus_hysa",
      item_id: demoLink.id,
      name: "Marcus High-Yield Savings",
      official_name: "Goldman Sachs Marcus Online Savings (4.40% APY)",
      mask: "8832",
      type: "depository",
      subtype: "savings",
      current_balance: 48250.0,
      available_balance: 48250.0,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-teal-400 via-emerald-500 to-green-600",
    },

    // 2. INVESTMENT & RETIREMENT ASSETS
    {
      id: "acc_vanguard_401k",
      item_id: demoLink.id,
      name: "Vanguard 401(k) Plan",
      official_name: "Vanguard Target Retirement 2060 Trust Plus",
      mask: "1092",
      type: "investment",
      subtype: "401k",
      current_balance: 248500.0,
      available_balance: 248500.0,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-blue-500 via-indigo-600 to-violet-700",
    },
    {
      id: "acc_fidelity_brokerage",
      item_id: demoLink.id,
      name: "Fidelity Brokerage Account",
      official_name: "Fidelity Individual Taxable Brokerage (Stocks & ETFs)",
      mask: "5540",
      type: "investment",
      subtype: "brokerage",
      current_balance: 132400.0,
      available_balance: 132400.0,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-violet-500 via-purple-600 to-indigo-700",
    },
    {
      id: "acc_crypto_vault",
      item_id: demoLink.id,
      name: "Coinbase Crypto Portfolio",
      official_name: "Coinbase Prime Institutional Custody (BTC, ETH, SOL)",
      mask: "9021",
      type: "investment",
      subtype: "crypto",
      current_balance: 16850.0,
      available_balance: 16850.0,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-purple-500 via-pink-500 to-rose-600",
    },

    // 3. MORTGAGES & FIXED LOANS (LIABILITIES)
    {
      id: "acc_rocket_mortgage",
      item_id: demoLink.id,
      name: "Rocket Mortgage 30-Yr Fixed",
      official_name: "Rocket Mortgage Conventional 30-Year Fixed (3.125%)",
      mask: "4110",
      type: "loan",
      subtype: "mortgage",
      current_balance: 318400.0,
      available_balance: null,
      limit_amount: 380000.0, // Original loan principal
      iso_currency_code: "USD",
      color_gradient: "from-rose-600 via-red-600 to-orange-700",
    },
    {
      id: "acc_nelnet_student",
      item_id: demoLink.id,
      name: "Nelnet Student Loan",
      official_name: "Federal Direct Graduate Unsubsidized Loan",
      mask: "7230",
      type: "loan",
      subtype: "student",
      current_balance: 18200.0,
      available_balance: null,
      limit_amount: 35000.0,
      iso_currency_code: "USD",
      color_gradient: "from-orange-500 via-amber-600 to-stone-700",
    },
    {
      id: "acc_tesla_auto",
      item_id: demoLink.id,
      name: "Tesla Auto Financing",
      official_name: "Tesla Finance 60-Month Auto Loan (2.99%)",
      mask: "3904",
      type: "loan",
      subtype: "auto",
      current_balance: 14500.0,
      available_balance: null,
      limit_amount: 45000.0,
      iso_currency_code: "USD",
      color_gradient: "from-slate-600 via-zinc-700 to-neutral-800",
    },

    // 4. REVOLVING CREDIT CARDS (LIABILITIES)
    {
      id: "acc_sapphire_pref",
      item_id: demoLink.id,
      name: "Chase Sapphire Preferred",
      official_name: "Chase Sapphire Preferred Visa Signature",
      mask: "4821",
      type: "credit",
      subtype: "credit card",
      current_balance: 1842.5,
      available_balance: 18157.5,
      limit_amount: 20000.0,
      iso_currency_code: "USD",
      color_gradient: "from-cyan-400 via-teal-500 to-emerald-500",
    },
    {
      id: "acc_amex_gold",
      item_id: demoLink.id,
      name: "Amex Gold Card",
      official_name: "American Express Premier Rewards Gold",
      mask: "9104",
      type: "credit",
      subtype: "credit card",
      current_balance: 3120.75,
      available_balance: null,
      limit_amount: null, // No preset spending limit
      iso_currency_code: "USD",
      color_gradient: "from-amber-400 via-orange-500 to-rose-500",
    },
    {
      id: "acc_venture_x",
      item_id: demoLink.id,
      name: "Capital One Venture X",
      official_name: "Capital One Venture X Rewards",
      mask: "3390",
      type: "credit",
      subtype: "credit card",
      current_balance: 840.1,
      available_balance: 29159.9,
      limit_amount: 30000.0,
      iso_currency_code: "USD",
      color_gradient: "from-purple-500 via-indigo-500 to-blue-600",
    },
  ];

  const demoAccounts: Omit<Account, "created_at" | "updated_at">[] = rawDemoAccounts.map((a) => ({
    ...a,
    id: `${a.id}_${targetUserId}`,
    user_id: targetUserId,
  }));

  await db.saveAccounts(demoAccounts);

  // Generate realistic transactions over recent days
  const today = new Date();
  const formatDaysAgo = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    return d.toISOString().split("T")[0];
  };

  const rawDemoTransactions: Omit<Transaction, "created_at" | "updated_at">[] = [
    // Income / Paychecks
    {
      id: "tx_income_1",
      account_id: "acc_checking",
      amount: -4850.0, // Negative is incoming money
      date: formatDaysAgo(2),
      authorized_date: formatDaysAgo(2),
      name: "Tech Corp Direct Deposit",
      merchant_name: "Tech Corp",
      category: "Income",
      category_detailed: "Salary & Wages",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Bi-weekly salary deposit",
    },
    {
      id: "tx_income_2",
      account_id: "acc_checking",
      amount: -4850.0,
      date: formatDaysAgo(16),
      authorized_date: formatDaysAgo(16),
      name: "Tech Corp Direct Deposit",
      merchant_name: "Tech Corp",
      category: "Income",
      category_detailed: "Salary & Wages",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Bi-weekly salary deposit",
    },

    // Investment dividends & contributions
    {
      id: "tx_hysa_interest",
      account_id: "acc_marcus_hysa",
      amount: -176.85, // Interest earned / income
      date: formatDaysAgo(1),
      authorized_date: formatDaysAgo(1),
      name: "Marcus Online Savings Interest",
      merchant_name: "Goldman Sachs Marcus",
      category: "Interest Income",
      category_detailed: "High-Yield Interest Earned",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "4.40% Annual Percentage Yield",
    },
    {
      id: "tx_fidelity_dividend",
      account_id: "acc_fidelity_brokerage",
      amount: -284.5,
      date: formatDaysAgo(5),
      authorized_date: formatDaysAgo(5),
      name: "Vanguard Total Stock ETF Dividend (VTI)",
      merchant_name: "Vanguard Group",
      category: "Dividends",
      category_detailed: "Quarterly ETF Cash Dividend",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Reinvested into index portfolio",
    },
    {
      id: "tx_401k_contribution",
      account_id: "acc_vanguard_401k",
      amount: -1250.0,
      date: formatDaysAgo(3),
      authorized_date: formatDaysAgo(3),
      name: "401(k) Elective Deferral & Employer Match",
      merchant_name: "Vanguard Retirement",
      category: "Investment Deposit",
      category_detailed: "Pre-tax 401k contribution",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Employer match + automated contribution",
    },

    // Fixed Loan & Mortgage Payments (Expenses)
    {
      id: "tx_mortgage_pmt",
      account_id: "acc_rocket_mortgage",
      amount: 2185.0,
      date: formatDaysAgo(3),
      authorized_date: formatDaysAgo(3),
      name: "Rocket Mortgage Monthly Payment",
      merchant_name: "Rocket Mortgage",
      category: "Housing & Real Estate",
      category_detailed: "Mortgage Principal & Escrow",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Principal $940, Interest $825, Escrow $420",
    },
    {
      id: "tx_student_loan_pmt",
      account_id: "acc_nelnet_student",
      amount: 280.0,
      date: formatDaysAgo(7),
      authorized_date: formatDaysAgo(7),
      name: "Nelnet Education Loan AutoDebit",
      merchant_name: "Nelnet",
      category: "Education & Debt",
      category_detailed: "Student Loan Payment",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Monthly student debt repayment",
    },
    {
      id: "tx_tesla_pmt",
      account_id: "acc_tesla_auto",
      amount: 425.0,
      date: formatDaysAgo(10),
      authorized_date: formatDaysAgo(10),
      name: "Tesla Auto Finance Direct Pay",
      merchant_name: "Tesla Finance",
      category: "Transportation",
      category_detailed: "Auto Loan Payment",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Vehicle loan repayment",
    },

    // Credit Card Everyday Transactions
    {
      id: "tx_1",
      account_id: "acc_sapphire_pref",
      amount: 142.8,
      date: formatDaysAgo(0),
      authorized_date: formatDaysAgo(0),
      name: "Nobu Downtown",
      merchant_name: "Nobu",
      category: "Food and Drink",
      category_detailed: "Fine Dining",
      pending: true,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: "Dinner with team",
    },
    {
      id: "tx_2",
      account_id: "acc_sapphire_pref",
      amount: 89.25,
      date: formatDaysAgo(1),
      authorized_date: formatDaysAgo(1),
      name: "Whole Foods Market",
      merchant_name: "Whole Foods",
      category: "Groceries",
      category_detailed: "Supermarkets and Groceries",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
    },
    {
      id: "tx_3",
      account_id: "acc_amex_gold",
      amount: 1299.0,
      date: formatDaysAgo(2),
      authorized_date: formatDaysAgo(2),
      name: "Apple Store Soho",
      merchant_name: "Apple",
      category: "Electronics & Tech",
      category_detailed: "Consumer Electronics",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: "New monitor setup",
    },
    {
      id: "tx_4",
      account_id: "acc_venture_x",
      amount: 540.0,
      date: formatDaysAgo(4),
      authorized_date: formatDaysAgo(4),
      name: "Delta Air Lines",
      merchant_name: "Delta",
      category: "Travel",
      category_detailed: "Airlines and Aviation",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Flight to SFO",
    },
    {
      id: "tx_6",
      account_id: "acc_amex_gold",
      amount: 32.5,
      date: formatDaysAgo(5),
      authorized_date: formatDaysAgo(5),
      name: "Blue Bottle Coffee",
      merchant_name: "Blue Bottle Coffee",
      category: "Food and Drink",
      category_detailed: "Coffee Shop",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
    },
    {
      id: "tx_7",
      account_id: "acc_venture_x",
      amount: 24.8,
      date: formatDaysAgo(6),
      authorized_date: formatDaysAgo(6),
      name: "Uber Trip",
      merchant_name: "Uber",
      category: "Transportation",
      category_detailed: "Ride Sharing",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
    },
    {
      id: "tx_8",
      account_id: "acc_sapphire_pref",
      amount: 15.99,
      date: formatDaysAgo(8),
      authorized_date: formatDaysAgo(8),
      name: "Netflix.com",
      merchant_name: "Netflix",
      category: "Entertainment",
      category_detailed: "Subscription Services",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Monthly subscription",
    },
    {
      id: "tx_9",
      account_id: "acc_amex_gold",
      amount: 215.4,
      date: formatDaysAgo(9),
      authorized_date: formatDaysAgo(9),
      name: "Equinox Gym",
      merchant_name: "Equinox",
      category: "Fitness & Health",
      category_detailed: "Gyms and Fitness Centers",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: null,
    },
    {
      id: "tx_10",
      account_id: "acc_sapphire_pref",
      amount: -45.0, // Refund
      date: formatDaysAgo(11),
      authorized_date: formatDaysAgo(11),
      name: "Amazon.com Refund",
      merchant_name: "Amazon",
      category: "Shopping",
      category_detailed: "Online Marketplace",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Returned item",
    },
    {
      id: "tx_11",
      account_id: "acc_crypto_vault",
      amount: -250.0,
      date: formatDaysAgo(12),
      authorized_date: formatDaysAgo(12),
      name: "Ethereum Staking Reward",
      merchant_name: "Coinbase Staking",
      category: "Dividends",
      category_detailed: "Crypto Staking Yield",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "ETH validator staking yield",
    },
  ];

  const demoTransactions: Omit<Transaction, "created_at" | "updated_at">[] = rawDemoTransactions.map((tx) => ({
    ...tx,
    id: `${tx.id}_${targetUserId}`,
    account_id: `${tx.account_id}_${targetUserId}`,
  }));

  await db.upsertTransactions(demoTransactions);
  return user;
}
