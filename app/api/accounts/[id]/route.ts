import { NextRequest, NextResponse } from "next/server";
import { accountsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;
    const body = await req.json();
    const { name } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        { error: "Account name is required and cannot be empty" },
        { status: 400 }
      );
    }

    const account = await accountsService.updateAccountName(
      user.id,
      id,
      name.trim()
    );

    return NextResponse.json({ success: true, account });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to update account name:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update account name" },
      { status: 500 }
    );
  }
}
