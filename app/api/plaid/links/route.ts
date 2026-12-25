import { NextRequest, NextResponse } from "next/server";
import { plaidService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const links = await plaidService.getUserLinks(user.id);
    return NextResponse.json({ links });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch Plaid links:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch connected institutions" },
      { status: 500 }
    );
  }
}
