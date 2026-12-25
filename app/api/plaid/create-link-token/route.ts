import { NextRequest, NextResponse } from "next/server";
import { isServerPlaidConfigured } from "@/lib/plaid";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { isNotFoundError, isValidationError } from "@/lib/errors";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    if (!isServerPlaidConfigured()) {
      return NextResponse.json(
        {
          error: "Plaid credentials not configured. Please set PLAID_CLIENT_ID and PLAID_SECRET environment variables.",
          isConfigured: false,
        },
        { status: 400 }
      );
    }

    let linkId: string | undefined;
    try {
      const body = await req.json();
      if (typeof body?.linkId === "string" && body.linkId.trim()) {
        linkId = body.linkId.trim();
      }
    } catch {
      // Empty request body is expected for standard link creation
    }

    const data = await plaidService.createLinkToken(user.id, linkId);
    return NextResponse.json({
      link_token: data.link_token,
      isConfigured: true,
      mode: linkId ? "update" : "create",
    });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    if (isValidationError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isNotFoundError(error)) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    const plaidMsg = error?.body?.error_message || error?.response?.data?.error_message;
    console.error("Error creating link token:", error?.body || error?.response?.data || error.message);
    return NextResponse.json(
      { error: plaidMsg || error.message || "Failed to create link token" },
      { status: 500 }
    );
  }
}
