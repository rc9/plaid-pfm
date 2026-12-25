import "./load-env";
import { getPlaidConfig, isServerPlaidConfigured } from "../lib/plaid";
import { getPrismaClient } from "../lib/prisma";
import {
  extractPlaidError,
  getOption,
  hasFlag,
  listLinksWithPlaidStatus,
  parseCliArgs,
} from "./plaid-utils";

function printHelp() {
  console.log(`Usage: npm run plaid:list -- [options]
       ./node_modules/.bin/jiti scripts/plaid-list-links.ts [options]

Lists existing Plaid links from the database and queries Plaid's /item/get and
/accounts/get APIs for live status, products, errors, and accounts.

Options:
  --user-id <id>          Filter links by database user ID
  --email <email>         Filter links by user email
  --access-token <token>  Inspect a specific Plaid access_token directly (repeatable)
  --no-db                 Skip database lookup (only valid with --access-token)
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

  if (!isServerPlaidConfigured()) {
    console.error(
      "Error: Plaid credentials are not configured. Ensure PLAID_CLIENT_ID and PLAID_SECRET are set in .env.local or your environment."
    );
    process.exit(1);
  }

  const userId = getOption(parsed, "user-id");
  const email = getOption(parsed, "email");
  const accessTokens = parsed.options["access-token"] || [];
  const noDb = hasFlag(parsed, "no-db");
  const jsonOutput = hasFlag(parsed, "json");

  if (noDb && accessTokens.length === 0) {
    console.error("Error: --no-db requires at least one --access-token.");
    process.exit(1);
  }

  const prisma = noDb ? undefined : getPrismaClient();

  try {
    const cfg = getPlaidConfig();
    const links = await listLinksWithPlaidStatus({
      prisma: prisma as any,
      userId,
      email,
      accessTokens: accessTokens.length > 0 ? accessTokens : undefined,
    });

    if (jsonOutput) {
      console.log(
        JSON.stringify(
          {
            plaidEnv: cfg.env,
            count: links.length,
            links,
          },
          null,
          2
        )
      );
      return;
    }

    console.log(`Plaid Environment: ${cfg.env}`);
    console.log(`Found ${links.length} link(s).\n`);

    if (links.length === 0) {
      console.log("No Plaid links found.");
      return;
    }

    links.forEach((link, idx) => {
      const title = link.institutionName || link.plaid.institutionName || "Unknown Institution";
      console.log(`[${idx + 1}] ${title}`);
      if (link.linkId) console.log(`    Link ID:        ${link.linkId}`);
      console.log(`    Item ID:        ${link.itemId || "unknown"}`);
      if (link.userId) {
        console.log(
          `    User:           ${link.userEmail ? `${link.userEmail} (${link.userId})` : link.userId}`
        );
      }
      console.log(`    Access Token:   ${link.maskedAccessToken}`);
      if (link.dbStatus) console.log(`    DB Status:      ${link.dbStatus}`);

      if (link.plaid.status === "skipped_demo") {
        console.log("    Plaid Status:   skipped (local demo token)");
      } else if (link.plaid.status === "error") {
        const err = link.plaid.apiError;
        console.log(
          `    Plaid Status:   ERROR (${err?.errorCode || err?.statusCode || "unknown"}): ${err?.errorMessage}`
        );
        if (err?.requestId) {
          console.log(`    Request ID:     ${err.requestId}`);
        }
      } else {
        const itemErr = link.plaid.itemError;
        console.log(
          `    Plaid Status:   ${itemErr ? `ITEM ERROR (${itemErr.errorCode}: ${itemErr.errorMessage})` : "healthy"}`
        );
        if (link.plaid.products?.length) {
          console.log(`    Products:       ${link.plaid.products.join(", ")}`);
        }
        if (link.plaid.billedProducts?.length) {
          console.log(`    Billed:         ${link.plaid.billedProducts.join(", ")}`);
        }
        if (link.plaid.lastSuccessfulUpdate) {
          console.log(`    Last Sync:      ${link.plaid.lastSuccessfulUpdate}`);
        }
        if (link.plaid.consentExpirationTime) {
          console.log(`    Consent Exp:    ${link.plaid.consentExpirationTime}`);
        }
      }

      if (link.accounts.length > 0) {
        console.log(`    Accounts (${link.accounts.length}):`);
        for (const acc of link.accounts) {
          const mask = acc.mask ? `****${acc.mask}` : "no mask";
          const bal =
            acc.currentBalance !== null
              ? ` | $${acc.currentBalance.toFixed(2)} ${acc.isoCurrencyCode || "USD"}`
              : "";
          console.log(
            `      - ${acc.name} (${mask}) [${acc.type}${acc.subtype ? `/${acc.subtype}` : ""}]${bal}`
          );
        }
      }

      console.log("");
    });

    console.log(
      "To remove an item: npm run plaid:remove -- --item-id <ITEM_ID>"
    );
  } finally {
    if (prisma) {
      await prisma.$disconnect();
    }
  }
}

main().catch((err) => {
  const details = extractPlaidError(err);
  console.error("Failed to list Plaid links:", details.errorMessage);
  process.exit(1);
});
