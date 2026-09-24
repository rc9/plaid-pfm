import { NextResponse } from "next/server";
import { createPlaidLinkToken } from "@/lib/plaid";

export async function POST() {
  try {
    if (!process.env.PLAID_CLIENT_ID || !process.env.PLAID_SECRET) {
      return NextResponse.json(
        {
          error: "Plaid credentials not configured. Please set PLAID_CLIENT_ID and PLAID_SECRET in .env.local",
          isConfigured: false,
        },
        { status: 400 }
      );
    }

    const data = await createPlaidLinkToken();
    return NextResponse.json({ link_token: data.link_token, isConfigured: true });
  } catch (error: any) {
    console.error("Error creating link token:", error?.response?.data || error.message);
    return NextResponse.json(
      { error: error?.response?.data?.error_message || error.message || "Failed to create link token" },
      { status: 500 }
    );
  }
}
