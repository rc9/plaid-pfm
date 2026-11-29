import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getEffectiveDbSchema, normalizePostgresUrl } from "../lib/prisma";
import { PrismaPostgresAdapter } from "../lib/db/prisma-postgres";
import { execSync } from "node:child_process";

async function main() {
  console.log("=== 1. Testing Schema Resolution Logic ===");

  const originalVercelEnv = process.env.VERCEL_ENV;
  const originalPostgresSchema = process.env.POSTGRES_SCHEMA;
  const originalDbSchema = process.env.DB_SCHEMA;

  try {
    // Test Preview default
    delete process.env.POSTGRES_SCHEMA;
    delete process.env.DB_SCHEMA;
    process.env.VERCEL_ENV = "preview";
    assert.strictEqual(getEffectiveDbSchema(), "stage", "Preview env should default to 'stage'");
    console.log("✔ VERCEL_ENV=preview correctly defaults to 'stage'");

    // Test Production default
    process.env.VERCEL_ENV = "production";
    assert.strictEqual(getEffectiveDbSchema(), "public", "Production env should default to 'public'");
    console.log("✔ VERCEL_ENV=production correctly defaults to 'public'");

    // Test explicit POSTGRES_SCHEMA override
    process.env.POSTGRES_SCHEMA = "staging_test";
    assert.strictEqual(getEffectiveDbSchema(), "staging_test", "Explicit POSTGRES_SCHEMA should take precedence");
    console.log("✔ POSTGRES_SCHEMA override takes top precedence");

    // Test URL normalization with schema
    const testUrl = "postgresql://user:pass@localhost:5432/db";
    const normalized = normalizePostgresUrl(testUrl, "stage");
    assert.ok(normalized.includes("schema=stage"), "Normalized URL must contain schema=stage");
    assert.ok(normalized.includes("pgbouncer=true"), "Normalized URL must contain pgbouncer=true");
    console.log("✔ normalizePostgresUrl appends pgbouncer=true and schema=stage");
  } finally {
    process.env.VERCEL_ENV = originalVercelEnv;
    process.env.POSTGRES_SCHEMA = originalPostgresSchema;
    process.env.DB_SCHEMA = originalDbSchema;
  }

  console.log("\n=== 2. Testing Stage Schema Database Isolation ===");
  const baseDbUrl =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm";

  const publicUrl = normalizePostgresUrl(baseDbUrl, "public");
  const stageUrl = normalizePostgresUrl(baseDbUrl, "stage");

  const publicPrisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: publicUrl }),
  });
  const stagePrisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: stageUrl }),
  });

  try {
    // Deploy migrations to stage schema
    console.log("Deploying migrations to 'stage' schema...");
    process.env.POSTGRES_URL = stageUrl;
    process.env.POSTGRES_URL_NON_POOLING = stageUrl;
    process.env.POSTGRES_SCHEMA = "stage";

    execSync("npx tsx scripts/db-deploy.ts", { stdio: "pipe", env: process.env });
    console.log("✔ Migrations successfully applied to 'stage' schema");

    // Inspect tables in 'stage' schema
    const stageTables = await stagePrisma.$queryRawUnsafe<{ table_name: string }[]>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'stage';"
    );
    const tableNames = stageTables.map((t) => t.table_name);
    console.log(`Found ${stageTables.length} tables in 'stage' schema:`, tableNames);

    assert.ok(tableNames.includes("users"), "stage schema must have 'users' table");
    assert.ok(tableNames.includes("bills"), "stage schema must have 'bills' table");
    assert.ok(tableNames.includes("accounts"), "stage schema must have 'accounts' table");
    assert.ok(tableNames.includes("_prisma_migrations"), "stage schema must have '_prisma_migrations' table");
    console.log("✔ All core models and migrations table exist in 'stage' schema");

    // Insert isolated user into stage schema
    const stageAdapter = new PrismaPostgresAdapter(stageUrl);
    await stageAdapter.init();

    const stageUser = await stageAdapter.upsertUser({
      email: "stage_isolated_user@egopfm.local",
      name: "Stage Only User",
    });
    console.log("Created user in 'stage' schema:", stageUser.email);

    // Verify stage user exists in stage
    const foundInStage = await stageAdapter.getUserById(stageUser.id);
    assert.ok(foundInStage, "User must exist in stage database");
    assert.strictEqual(foundInStage.email, "stage_isolated_user@egopfm.local");

    // Verify stage user DOES NOT exist in public (prod)
    const publicAdapter = new PrismaPostgresAdapter(publicUrl);
    await publicAdapter.init();

    const foundInPublic = await publicAdapter.getUserById(stageUser.id);
    assert.strictEqual(foundInPublic, null, "Stage user must NOT exist in public (prod) database");
    console.log("✔ Verified: Stage data is 100% isolated and does NOT exist in public schema!");

    // Clean up stage schema
    await stagePrisma.$executeRawUnsafe("DROP SCHEMA IF EXISTS stage CASCADE;");
    console.log("✔ Cleaned up test stage schema");

    console.log("\n All Stage DB Isolation checks passed successfully!");
  } finally {
    await publicPrisma.$disconnect();
    await stagePrisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
