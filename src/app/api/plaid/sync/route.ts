import { NextRequest, NextResponse } from "next/server";
import { syncPlaidTransactions, fetchPlaidAccounts, getPlaidCredentialsFromRequest } from "@/lib/plaid";
import { db } from "@/lib/db";
import { Transaction } from "@/lib/db/types";
import { benefitsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const links = await db.getPlaidLinks(user.id);
    const accounts = await db.getAccounts({ userId: user.id });

    let latestTimestamp: string | null = null;
    let anyLinkError = false;

    for (const link of links) {
      if (link.status === "error" || link.status === "bad") {
        anyLinkError = true;
      }
      if (link.updated_at) {
        if (!latestTimestamp || new Date(link.updated_at).getTime() > new Date(latestTimestamp).getTime()) {
          latestTimestamp = link.updated_at;
        }
      }
    }

    for (const acc of accounts) {
      if (acc.updated_at) {
        if (!latestTimestamp || new Date(acc.updated_at).getTime() > new Date(latestTimestamp).getTime()) {
          latestTimestamp = acc.updated_at;
        }
      }
    }

    return NextResponse.json({
      lastRefreshedAt: latestTimestamp,
      lastSyncStatus: anyLinkError ? "error" : "success",
    });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to get sync status:", error);
    return NextResponse.json({ error: error.message || "Failed to get sync status" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const credentials = getPlaidCredentialsFromRequest(req);
    if (!credentials) {
      return NextResponse.json(
        { error: "Plaid credentials not configured. Please configure your Plaid keys in Plaid Setup." },
        { status: 400 }
      );
    }

    const allLinks = await db.getPlaidLinks(user.id);
    // Scope links to this client_id if tagged, or all links if untagged
    const links = allLinks.filter(
      (link) => !link.client_id || link.client_id === credentials.clientId
    );

    if (links.length === 0) {
      // Tapping sync accounts should check if benefits should be reloaded even if no new account updates occur.
      // Always compare the benefit update timestamp to the latest account transaction.
      let benefitsCheck = { checked: true, reloaded: false, reloadedAccountIds: [] as string[] };
      try {
        benefitsCheck = await benefitsService.checkAndReloadUserBenefits(user.id);
      } catch (err: any) {
        console.error("Error checking/reloading benefits when no links to sync:", err?.message);
      }

      return NextResponse.json({
        success: true,
        message: "No connected accounts to sync for this Plaid configuration.",
        lastRefreshedAt: new Date().toISOString(),
        synced: { added: 0, modified: 0, removed: 0 },
        benefits: benefitsCheck,
      });
    }

    let totalAdded = 0;
    let totalModified = 0;
    let totalRemoved = 0;

    for (const link of links) {
      if (link.access_token === "access-demo-token") {
        // Skip demo token from hitting real Plaid API
        continue;
      }

      // Update balances
      try {
        const accountsData = await fetchPlaidAccounts(link.access_token, credentials);
        const updatedAccounts = accountsData.accounts.map((a) => ({
          id: a.account_id,
          user_id: user.id,
          item_id: link.id,
          name: a.name,
          official_name: a.official_name || null,
          mask: a.mask || null,
          type: a.type,
          subtype: a.subtype || null,
          current_balance: a.balances.current ?? 0,
          available_balance: a.balances.available ?? null,
          limit_amount: a.balances.limit ?? null,
          iso_currency_code: a.balances.iso_currency_code || "USD",
          color_gradient: null,
        }));
        await db.saveAccounts(updatedAccounts);
      } catch (err: any) {
        console.error(`Error updating balances for link ${link.id}:`, err?.message);
      }

      // Sync transactions
      try {
        const syncResult = await syncPlaidTransactions(link.access_token, link.sync_cursor, credentials);

        const allUpserts = [...syncResult.added, ...syncResult.modified];
        if (allUpserts.length > 0) {
          const transactionsToSave: Omit<Transaction, "created_at" | "updated_at">[] = allUpserts.map((tx) => ({
            id: tx.transaction_id,
            account_id: tx.account_id,
            amount: tx.amount,
            date: tx.date,
            authorized_date: tx.authorized_date || null,
            name: tx.name,
            merchant_name: tx.merchant_name || null,
            category: tx.personal_finance_category?.primary || tx.category?.[0] || "General",
            category_detailed: tx.personal_finance_category?.detailed || tx.category?.join(", ") || null,
            pending: Boolean(tx.pending),
            payment_channel: tx.payment_channel || null,
            iso_currency_code: tx.iso_currency_code || "USD",
            notes: null,
          }));
          await db.upsertTransactions(transactionsToSave);
        }

        if (syncResult.removed.length > 0) {
          await db.deleteTransactions(syncResult.removed.map((r) => r.transaction_id));
        }

        if (syncResult.nextCursor) {
          await db.updatePlaidLinkCursor(link.id, syncResult.nextCursor);
        }

        totalAdded += syncResult.added.length;
        totalModified += syncResult.modified.length;
        totalRemoved += syncResult.removed.length;
      } catch (err: any) {
        console.error(`Error syncing transactions for link ${link.id}:`, err?.message);
      }
    }

    // Tapping sync accounts should check if benefits should be reloaded even if no new account updates occur.
    // Always compare the benefit update timestamp to the latest account transaction.
    let benefitsCheck = { checked: true, reloaded: false, reloadedAccountIds: [] as string[] };
    try {
      benefitsCheck = await benefitsService.checkAndReloadUserBenefits(user.id);
    } catch (err: any) {
      console.error("Error checking/reloading benefits after Plaid sync:", err?.message);
    }

    return NextResponse.json({
      success: true,
      lastRefreshedAt: new Date().toISOString(),
      synced: {
        added: totalAdded,
        modified: totalModified,
        removed: totalRemoved,
      },
      benefits: benefitsCheck,
    });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Sync failed:", error);
    return NextResponse.json({ error: error.message || "Sync failed" }, { status: 500 });
  }
}
