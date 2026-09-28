import { NextRequest, NextResponse } from "next/server";
import { createPlaidLinkToken, getPlaidCredentialsFromRequest } from "@/lib/plaid";
import { authenticateRequest } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth instanceof NextResponse) return auth;
    const { user } = auth;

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

    const data = await createPlaidLinkToken(user.id, credentials);
    return NextResponse.json({ link_token: data.link_token, isConfigured: true });
  } catch (error: any) {
    console.error("Error creating link token:", error?.response?.data || error.message);
    return NextResponse.json(
      { error: error?.response?.data?.error_message || error.message || "Failed to create link token" },
      { status: 500 }
    );
  }
}
