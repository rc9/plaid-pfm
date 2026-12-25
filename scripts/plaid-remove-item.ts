import "./load-env";
import { getPlaidConfig, isServerPlaidConfigured } from "../lib/plaid";
import { getPrismaClient } from "../lib/prisma";
import {
  extractPlaidError,
  getOption,
  hasFlag,
  parseCliArgs,
  removePlaidTarget,
  RemoveItemResult,
} from "./plaid-utils";

function printHelp() {
  console.log(`Usage: npm run plaid:remove -- [item_id_or_link_id] [options]
       ./node_modules/.bin/jiti scripts/plaid-remove-item.ts [item_id_or_link_id] [options]

Removes a Plaid Item via Plaid's /item/remove API and deletes the matching
PlaidLink (and its linked accounts) from the local database.

Options:
  --item-id <id>          Plaid item_id to remove
  --link-id <id>          Database PlaidLink.id to remove
  --access-token <token>  Plaid access_token to remove directly
  --user-id <id>          Restrict database lookup to a specific user ID
  --all                   Remove ALL Plaid links in the database (requires --yes)
  --plaid-only            Only call Plaid /item/remove; keep database records
  --db-only               Only delete from database; skip Plaid API call
  --force                 Continue DB cleanup if Plaid returns ITEM_NOT_FOUND / INVALID_ACCESS_TOKEN
  --dry-run               Show what would be removed without making changes
  -y, --yes               Confirm destructive bulk operations (required for --all)
  --json                  Output machine-readable JSON
  -h, --help              Show this help message
`);
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (hasFlag(parsed, "h", "help")) {
    printHelp();
    return;
  }

  const itemId = getOption(parsed, "item-id") || parsed.positionals[0];
  const linkId = getOption(parsed, "link-id");
  const accessToken = getOption(parsed, "access-token");
  const userId = getOption(parsed, "user-id");
  const removeAll = hasFlag(parsed, "all");
  const plaidOnly = hasFlag(parsed, "plaid-only");
  const dbOnly = hasFlag(parsed, "db-only");
  const force = hasFlag(parsed, "force");
  const dryRun = hasFlag(parsed, "dry-run");
  const yes = hasFlag(parsed, "y", "yes");
  const jsonOutput = hasFlag(parsed, "json");

  if (!dbOnly && !isServerPlaidConfigured()) {
    console.error(
      "Error: Plaid credentials are not configured. Ensure PLAID_CLIENT_ID and PLAID_SECRET are set in .env.local or your environment."
    );
    process.exit(1);
  }

  if (plaidOnly && dbOnly) {
    console.error("Error: Cannot pass both --plaid-only and --db-only.");
    process.exit(1);
  }

  if (removeAll && !yes && !dryRun) {
    console.error("Error: --all requires --yes (or use --dry-run first to preview).");
    process.exit(1);
  }

  if (!removeAll && !itemId && !linkId && !accessToken) {
    printHelp();
    process.exit(1);
  }

  const useDb = !(plaidOnly && accessToken && !itemId && !linkId);
  const prisma = useDb ? getPrismaClient() : undefined;

  try {
    const cfg = getPlaidConfig();
    const results: RemoveItemResult[] = [];

    if (removeAll) {
      if (!prisma) {
        throw new Error("Database client is required for --all.");
      }
      const links = await prisma.plaidLink.findMany({
        where: userId ? { userId } : undefined,
        orderBy: { createdAt: "desc" },
      });

      for (const link of links) {
        const res = await removePlaidTarget({
          prisma: prisma as any,
          itemId: link.itemId,
          linkId: link.id,
          userId: link.userId,
          plaidOnly,
          dbOnly,
          force,
          dryRun,
        });
        results.push(res);
      }
    } else {
      const res = await removePlaidTarget({
        prisma: prisma as any,
        itemId,
        linkId,
        accessToken,
        userId,
        plaidOnly,
        dbOnly,
        force,
        dryRun,
      });
      results.push(res);
    }

    if (jsonOutput) {
      console.log(
        JSON.stringify(
          {
            plaidEnv: cfg.env,
            results,
          },
          null,
          2
        )
      );
      return;
    }

    console.log(`Plaid Environment: ${cfg.env}`);
    if (results.length === 0) {
      console.log("No matching Plaid links found.");
      return;
    }

    for (const res of results) {
      const label = res.institutionName || res.itemId || res.linkId || "Item";
      if (res.dryRun) {
        console.log(`[DRY RUN] Would remove ${label}`);
        console.log(`  Item ID:      ${res.itemId || "unknown"}`);
        if (res.linkId) console.log(`  Link ID:      ${res.linkId}`);
        console.log(`  Access Token: ${res.maskedAccessToken}`);
        continue;
      }

      console.log(`Processed ${label}:`);
      console.log(`  Item ID:      ${res.itemId || "unknown"}`);
      if (res.linkId) console.log(`  Link ID:      ${res.linkId}`);
      console.log(
        `  Plaid API:    ${
          res.plaidRemoved
            ? `removed (request_id: ${res.plaidRequestId || "n/a"})`
            : res.plaidSkippedReason
            ? `skipped (${res.plaidSkippedReason})`
            : "skipped"
        }`
      );
      console.log(
        `  Database:     ${
          res.dbRemoved
            ? `deleted PlaidLink and ${res.dbDeletedAccountsCount} account(s)`
            : "not modified"
        }`
      );
    }
  } finally {
    if (prisma) {
      await prisma.$disconnect();
    }
  }
}

main().catch((err) => {
  const details = extractPlaidError(err);
  const codePart = details.errorCode ? ` (${details.errorCode})` : "";
  console.error(`Failed to remove Plaid item${codePart}: ${details.errorMessage}`);
  if (details.requestId) {
    console.error(`Plaid Request ID: ${details.requestId}`);
  }
  process.exit(1);
});
