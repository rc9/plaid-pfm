import { db } from "./db";
import { Account, Transaction, PlaidItem } from "./db/types";

export async function seedDemoData(): Promise<void> {
  await db.init();

  // Check if we already have items
  const existingItems = await db.getPlaidItems();
  if (existingItems.length > 0) {
    return; // Already seeded or has real data
  }

  const demoItem: Omit<PlaidItem, "created_at" | "updated_at"> = {
    id: "item_demo_1",
    item_id: "demo_item_chase_amex",
    access_token: "access-demo-token",
    institution_id: "ins_demo",
    institution_name: "Personal Cards (Demo)",
    sync_cursor: "cursor_demo_complete",
    status: "good",
  };

  await db.savePlaidItem(demoItem);

  const demoAccounts: Omit<Account, "created_at" | "updated_at">[] = [
    {
      id: "acc_sapphire_pref",
      item_id: demoItem.id,
      name: "Chase Sapphire Preferred",
      official_name: "Chase Sapphire Preferred Visa Signature",
      mask: "4821",
      type: "credit",
      subtype: "credit card",
      current_balance: 1842.50,
      available_balance: 18157.50,
      limit_amount: 20000.00,
      iso_currency_code: "USD",
      color_gradient: "from-cyan-400 via-teal-500 to-emerald-500",
    },
    {
      id: "acc_amex_gold",
      item_id: demoItem.id,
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
      item_id: demoItem.id,
      name: "Capital One Venture X",
      official_name: "Capital One Venture X Rewards",
      mask: "3390",
      type: "credit",
      subtype: "credit card",
      current_balance: 840.10,
      available_balance: 29159.90,
      limit_amount: 30000.00,
      iso_currency_code: "USD",
      color_gradient: "from-purple-500 via-indigo-500 to-blue-600",
    },
    {
      id: "acc_checking",
      item_id: demoItem.id,
      name: "Primary Checking",
      official_name: "Total Checking Account",
      mask: "6621",
      type: "depository",
      subtype: "checking",
      current_balance: 14500.00,
      available_balance: 14500.00,
      limit_amount: null,
      iso_currency_code: "USD",
      color_gradient: "from-emerald-400 via-green-500 to-teal-700",
    },
  ];

  await db.saveAccounts(demoAccounts);

  // Generate realistic transactions over recent days
  const today = new Date();
  const formatDaysAgo = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    return d.toISOString().split("T")[0];
  };

  const demoTransactions: Omit<Transaction, "created_at" | "updated_at">[] = [
    {
      id: "tx_1",
      account_id: "acc_sapphire_pref",
      amount: 142.80,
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
      amount: 1299.00,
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
      amount: 540.00,
      date: formatDaysAgo(3),
      authorized_date: formatDaysAgo(3),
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
      id: "tx_5",
      account_id: "acc_checking",
      amount: -4500.00, // Negative means income/money coming in
      date: formatDaysAgo(4),
      authorized_date: formatDaysAgo(4),
      name: "Payroll Direct Deposit",
      merchant_name: "Tech Employer Inc",
      category: "Income",
      category_detailed: "Salary & Wages",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Bi-weekly paycheck",
    },
    {
      id: "tx_6",
      account_id: "acc_amex_gold",
      amount: 32.50,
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
      amount: 24.80,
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
      date: formatDaysAgo(7),
      authorized_date: formatDaysAgo(7),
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
      amount: 215.40,
      date: formatDaysAgo(8),
      authorized_date: formatDaysAgo(8),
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
      amount: -45.00, // Refund
      date: formatDaysAgo(9),
      authorized_date: formatDaysAgo(9),
      name: "Amazon.com Refund",
      merchant_name: "Amazon",
      category: "Shopping",
      category_detailed: "Online Marketplace",
      pending: false,
      payment_channel: "online",
      iso_currency_code: "USD",
      notes: "Returned item",
    },
  ];

  await db.upsertTransactions(demoTransactions);
}
