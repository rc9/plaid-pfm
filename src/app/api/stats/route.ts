import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateRequest } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth instanceof NextResponse) return auth;
    const { user } = auth;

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
    console.error("Failed to fetch stats:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
