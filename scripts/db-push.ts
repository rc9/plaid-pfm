import { execSync } from "node:child_process";
import { getEffectiveDbSchema, normalizePostgresUrl } from "../src/lib/prisma";

function main() {
  const vercelEnv = process.env.VERCEL_ENV || "local";
  const targetSchema = getEffectiveDbSchema();

  console.log(`[DB Push] Environment: ${vercelEnv}`);
  console.log(`[DB Push] Target Database Schema: "${targetSchema}"`);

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

  console.log(`[DB Push] Running: prisma db push against schema "${targetSchema}"...`);

  try {
    execSync("npx prisma db push --skip-generate", {
      stdio: "inherit",
      env: process.env,
    });
    console.log(`[DB Push] Successfully pushed schema to "${targetSchema}"!`);
  } catch (err: any) {
    console.error(`[DB Push] Failed to push schema to "${targetSchema}":`, err.message);
    process.exit(1);
  }
}

main();
