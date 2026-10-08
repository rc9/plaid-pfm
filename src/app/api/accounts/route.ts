import { NextRequest, NextResponse } from "next/server";
import { accountsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const result = await accountsService.getUserAccountsAndLinks(user.id);
    return NextResponse.json(result);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch accounts:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
