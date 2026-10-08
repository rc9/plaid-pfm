import { NextRequest, NextResponse } from "next/server";
import { getPlaidCredentialsFromRequest } from "@/lib/plaid";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const credentials = getPlaidCredentialsFromRequest(req);
    if (!credentials) {
      return NextResponse.json(
        {
          error: "Plaid credentials not configured. Please configure your Plaid keys in Plaid Setup.",
          isConfigured: false,
        },
        { status: 400 }
      );
    }

    const data = await plaidService.createLinkToken(user.id, credentials);
    return NextResponse.json({ link_token: data.link_token, isConfigured: true });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Error creating link token:", error?.response?.data || error.message);
    return NextResponse.json(
      { error: error?.response?.data?.error_message || error.message || "Failed to create link token" },
      { status: 500 }
    );
  }
}
