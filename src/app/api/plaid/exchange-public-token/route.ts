import { NextRequest, NextResponse } from "next/server";
import {
  exchangePlaidPublicToken,
  fetchPlaidAccounts,
  syncPlaidTransactions,
  getPlaidCredentialsFromRequest,
} from "@/lib/plaid";
import { db } from "@/lib/db";
import { Account, Transaction } from "@/lib/db/types";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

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

    const { public_token, institution } = await req.json();

    if (!public_token) {
      return NextResponse.json({ error: "Missing public_token" }, { status: 400 });
    }

    // 1. Exchange public token for access token using client or server env credentials
    const exchangeData = await exchangePlaidPublicToken(public_token, credentials);
    const accessToken = exchangeData.access_token;
    const itemId = exchangeData.item_id;

    // 2. Override existing link if same institution was already connected
    const existingLinks = await db.getPlaidLinks(user.id);
    const duplicateLink = existingLinks.find(
      (link) =>
        link.id !== "item_demo_1" &&
        ((institution?.institution_id && link.institution_id === institution.institution_id) ||
         (institution?.name && link.institution_name === institution.name))
    );

    if (duplicateLink) {
      console.log(`[Plaid Link] Reconnecting existing institution: ${institution?.name || duplicateLink.id}. Overriding previous connection.`);
      await db.deletePlaidLink(duplicateLink.id, user.id);
    }

    // Save Plaid Link to DB with client_id and user_id
    const plaidLink = await db.savePlaidLink({
      id: `item_${itemId}`,
      item_id: itemId,
      access_token: accessToken,
      institution_id: institution?.institution_id || null,
      institution_name: institution?.name || "Connected Bank",
      sync_cursor: null,
      status: "good",
      client_id: credentials.clientId,
      user_id: user.id,
    });

    // 3. Fetch Accounts and save to DB
    const accountsData = await fetchPlaidAccounts(accessToken, credentials);
    const accountsToSave: Omit<Account, "created_at" | "updated_at">[] = accountsData.accounts.map((a, idx) => {
      const type = (a.type || "").toLowerCase();
      const subtype = (a.subtype || "").toLowerCase();
      let gradient = "from-cyan-400 via-teal-500 to-emerald-500";

      if (type === "depository") {
        gradient = "from-emerald-400 via-teal-500 to-cyan-600";
      } else if (type === "investment") {
        gradient = "from-blue-500 via-indigo-600 to-violet-700";
      } else if (type === "loan") {
        if (subtype.includes("mortgage") || a.name.toLowerCase().includes("mortgage")) {
          gradient = "from-rose-600 via-red-600 to-orange-700";
        } else {
          gradient = "from-orange-500 via-amber-600 to-stone-700";
        }
      } else {
        const creditGradients = [
          "from-cyan-400 via-teal-500 to-emerald-500",
          "from-amber-400 via-orange-500 to-rose-500",
          "from-purple-500 via-indigo-500 to-blue-600",
          "from-pink-500 via-rose-500 to-yellow-400",
        ];
        gradient = creditGradients[idx % creditGradients.length];
      }

      return {
        id: a.account_id,
        user_id: user.id,
        item_id: plaidLink.id,
        name: a.name,
        official_name: a.official_name || null,
        mask: a.mask || null,
        type: a.type,
        subtype: a.subtype || null,
        current_balance: a.balances.current ?? 0,
        available_balance: a.balances.available ?? null,
        limit_amount: a.balances.limit ?? null,
        iso_currency_code: a.balances.iso_currency_code || "USD",
        color_gradient: gradient,
      };
    });

    await db.saveAccounts(accountsToSave);

    // 4. Initial Sync of Transactions
    const syncRes = await syncPlaidTransactions(accessToken, null, credentials);

    if (syncRes.added.length > 0 || syncRes.modified.length > 0) {
      const allTx = [...syncRes.added, ...syncRes.modified];
      const transactionsToSave: Omit<Transaction, "created_at" | "updated_at">[] = allTx.map((tx) => ({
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

    if (syncRes.nextCursor) {
      await db.updatePlaidLinkCursor(plaidLink.id, syncRes.nextCursor);
    }

    return NextResponse.json({
      success: true,
      linkId: plaidLink.id,
      itemId: plaidLink.id,
      accountsCount: accountsToSave.length,
      syncedTransactions: syncRes.added.length,
    });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Error exchanging token:", error?.response?.data || error.message);
    return NextResponse.json(
      { error: error?.response?.data?.error_message || error.message || "Failed to exchange token" },
      { status: 500 }
    );
  }
}
