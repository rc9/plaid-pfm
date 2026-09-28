import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const { searchParams } = new URL(req.url);
    const accountId = searchParams.get("accountId") || undefined;
    const accountType = searchParams.get("accountType") || undefined;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;

    const stats = await db.getTransactionStats({
      userId: user.id,
      accountId,
      accountType,
      startDate,
      endDate,
    });
    return NextResponse.json(stats);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch stats:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
