import { NextRequest, NextResponse } from "next/server";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { isNotFoundError, isValidationError } from "@/lib/errors";

export async function DELETE(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;

    if (!id || !id.trim()) {
      return NextResponse.json({ error: "Missing link ID" }, { status: 400 });
    }

    const result = await plaidService.disconnectLink(user.id, id.trim());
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
    console.error("Error disconnecting Plaid link:", error?.body || error?.response?.data || error.message);
    return NextResponse.json(
      { error: plaidMsg || error.message || "Failed to disconnect bank" },
      { status: 500 }
    );
  }
}
