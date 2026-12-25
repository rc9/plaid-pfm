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
        { error: "Plaid credentials not configured. Please set PLAID_CLIENT_ID and PLAID_SECRET environment variables." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const linkId = typeof body?.linkId === "string" ? body.linkId.trim() : "";

    if (!linkId) {
      return NextResponse.json({ error: "Missing linkId" }, { status: 400 });
    }

    const result = await plaidService.completeLinkUpdate(user.id, linkId);
    return NextResponse.json(result);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    if (isValidationError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isNotFoundError(error)) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    const plaidMsg = error?.body?.error_message || error?.response?.data?.error_message;
    console.error("Error completing Plaid update mode:", error?.body || error?.response?.data || error.message);
    return NextResponse.json(
      { error: plaidMsg || error.message || "Failed to update Plaid connection" },
      { status: 500 }
    );
  }
}
