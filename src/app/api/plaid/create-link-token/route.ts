import { NextRequest, NextResponse } from "next/server";
import { createPlaidLinkToken, getPlaidCredentialsFromRequest } from "@/lib/plaid";

export async function POST(req: NextRequest) {
  try {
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

    const data = await createPlaidLinkToken("user_default", credentials);
    return NextResponse.json({ link_token: data.link_token, isConfigured: true });
  } catch (error: any) {
    console.error("Error creating link token:", error?.response?.data || error.message);
    return NextResponse.json(
      { error: error?.response?.data?.error_message || error.message || "Failed to create link token" },
      { status: 500 }
    );
  }
}
