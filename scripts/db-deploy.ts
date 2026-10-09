import { execSync } from "node:child_process";
import { getEffectiveDbSchema, normalizePostgresUrl } from "../src/lib/prisma";

function main() {
  const vercelEnv = process.env.VERCEL_ENV || "local";
  const targetSchema = getEffectiveDbSchema();

  console.log(`[DB Deploy] Environment: ${vercelEnv}`);
  console.log(`[DB Deploy] Target Database Schema: "${targetSchema}"`);

  const rawUrl =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm";

  const rawDirectUrl =
    process.env.POSTGRES_URL_NON_POOLING ||
    rawUrl;

  const normalizedUrl = normalizePostgresUrl(rawUrl, targetSchema);
  const normalizedDirectUrl = normalizePostgresUrl(rawDirectUrl, targetSchema);

  // Set environment variables for prisma CLI child process
  process.env.POSTGRES_URL = normalizedUrl;
  process.env.POSTGRES_URL_NON_POOLING = normalizedDirectUrl;
  process.env.DATABASE_URL = normalizedUrl;

  console.log(`[DB Deploy] Running: prisma migrate deploy against schema "${targetSchema}"...`);

  try {
    execSync("npx prisma migrate deploy", {
      stdio: "inherit",
      env: process.env,
    });
    console.log(`[DB Deploy] Successfully deployed migrations to schema "${targetSchema}"!`);
  } catch (err: any) {
    console.error(`[DB Deploy] Failed to deploy migrations to schema "${targetSchema}":`, err.message);
    process.exit(1);
  }
}

main();
