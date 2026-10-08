import { NextRequest, NextResponse } from "next/server";
import { getPlaidCredentialsFromRequest } from "@/lib/plaid";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const status = await plaidService.getSyncStatus(user.id);
    return NextResponse.json(status);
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

    const result = await plaidService.syncUserData(user.id, credentials);
    return NextResponse.json(result);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Sync failed:", error);
    return NextResponse.json({ error: error.message || "Sync failed" }, { status: 500 });
  }
}
