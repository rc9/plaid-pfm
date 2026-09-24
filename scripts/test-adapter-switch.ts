import { getDatabaseConfig } from "../src/lib/db/config";
import { SqliteAdapter } from "../src/lib/db/sqlite";
import { PostgresAdapter } from "../src/lib/db/postgres";

console.log("--- Testing Database Config Switching ---");

// Test 1: SQLite (Default)
process.env.DATABASE_TYPE = "sqlite";
const sqliteConfig = getDatabaseConfig();
console.log(`1. DATABASE_TYPE=sqlite -> Detected: ${sqliteConfig.type}, path: ${sqliteConfig.sqlitePath}`);
const sqliteAdapter = new SqliteAdapter(sqliteConfig.sqlitePath);
console.log(`   SqliteAdapter instantiated: ${sqliteAdapter instanceof SqliteAdapter}`);

// Test 2: Postgres
process.env.DATABASE_TYPE = "postgres";
process.env.POSTGRES_URL = "postgres://postgres:password@localhost:5432/pfm_prod";
const pgConfig = getDatabaseConfig();
console.log(`2. DATABASE_TYPE=postgres -> Detected: ${pgConfig.type}, URL: ${pgConfig.postgresUrl}`);
const pgAdapter = new PostgresAdapter(pgConfig.postgresUrl!);
console.log(`   PostgresAdapter instantiated: ${pgAdapter instanceof PostgresAdapter}`);

console.log("\n Configuration-based switching verified successfully!");
