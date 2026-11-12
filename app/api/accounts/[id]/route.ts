import { NextRequest, NextResponse } from "next/server";
import { accountsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { isValidationError, isNotFoundError } from "@/lib/errors";

export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;
    const body = await req.json();
    const { name } = body;

    const account = await accountsService.updateAccountName(
      user.id,
      id,
      name
    );

    return NextResponse.json({ success: true, account });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    if (isValidationError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isNotFoundError(error)) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("Failed to update account name:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update account name" },
      { status: 500 }
    );
  }
}
