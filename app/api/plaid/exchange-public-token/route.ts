import { NextRequest, NextResponse } from "next/server";
import { isServerPlaidConfigured } from "@/lib/plaid";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    if (!isServerPlaidConfigured()) {
      return NextResponse.json(
        { error: "Plaid credentials not configured. Please set PLAID_CLIENT_ID and PLAID_SECRET environment variables." },
        { status: 400 }
      );
    }

    const { public_token, institution } = await req.json();

    if (!public_token) {
      return NextResponse.json({ error: "Missing public_token" }, { status: 400 });
    }

    const result = await plaidService.exchangeAndLinkAccount(user.id, {
      publicToken: public_token,
      institution,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Error exchanging token:", error?.response?.data || error.message);
    return NextResponse.json(
      { error: error?.response?.data?.error_message || error.message || "Failed to exchange token" },
      { status: 500 }
    );
  }
}
