import { db } from "../src/lib/db";
import { seedDemoData } from "../src/lib/mock-data";

async function main() {
  console.log("--- 1. Testing DB Initialization and Seeding ---");
  const demoUser = await seedDemoData();

  console.log("\n--- 2. Testing Accounts Retrieval ---");
  const accounts = await db.getAccounts({ userId: demoUser.id });
  console.log(`Found ${accounts.length} accounts:`);
  for (const a of accounts) {
    console.log(`  - [${a.type.toUpperCase()}] ${a.name} (**** ${a.mask}): Balance $${a.current_balance}`);
  }

  console.log("\n--- 3. Testing Transactions Filtering & Sorting ---");
  const { transactions, total } = await db.getTransactions({ userId: demoUser.id, limit: 5 });
  console.log(`Total transactions in DB: ${total}. Showing first 5:`);
  for (const t of transactions) {
    const sign = t.amount > 0 ? "-" : "+";
    console.log(`  - ${t.date} | ${t.name.padEnd(24)} | ${t.category?.padEnd(16)} | ${sign}$${Math.abs(t.amount).toFixed(2)}`);
  }

  console.log("\n--- 4. Testing Stats Aggregation ---");
  const stats = await db.getTransactionStats({ userId: demoUser.id });
  console.log(`Total Spent: $${stats.totalSpend.toFixed(2)}`);
  console.log(`Total Income: $${stats.totalIncome.toFixed(2)}`);
  console.log(`Net Cashflow: $${stats.netCashflow.toFixed(2)}`);
  console.log(`Credit Debt: $${stats.creditDebt.toFixed(2)}`);
  console.log(`Liquid Assets: $${stats.cashAssets.toFixed(2)}`);
  console.log("Top Categories:");
  for (const cat of stats.categories.slice(0, 4)) {
    console.log(`  * ${cat.category}: $${cat.amount.toFixed(2)} (${cat.percentage}%)`);
  }

  console.log("\n All SQLite database layer operations passed successfully!");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
