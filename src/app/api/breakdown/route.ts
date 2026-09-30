import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { CashflowBreakdownFilters } from "@/lib/db/types";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const { searchParams } = new URL(req.url);
    const timeframeParam = searchParams.get("timeframe");
    const timeframe: "monthly" | "yearly" | "overall" =
      timeframeParam === "yearly" || timeframeParam === "overall"
        ? timeframeParam
        : "monthly";

    const month = searchParams.get("month") || undefined;
    const year = searchParams.get("year") || undefined;
    const accountId = searchParams.get("accountId") || undefined;
    const category = searchParams.get("category") || undefined;

    const filters: CashflowBreakdownFilters = {
      userId: user.id,
      timeframe,
      month,
      year,
      accountId,
      category,
    };

    const breakdown = await db.getCashflowBreakdown(filters);
    return NextResponse.json(breakdown);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch cashflow breakdown:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
