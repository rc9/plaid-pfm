import { NextRequest, NextResponse } from "next/server";
import { transactionsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { CashflowBreakdownFilters } from "@/lib/db/types";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const { searchParams } = new URL(req.url);
    const timeframeParam = searchParams.get("timeframe");
    const timeframe: "monthly" | "yearly" =
      timeframeParam === "yearly" ? "yearly" : "monthly";

    const month = searchParams.get("month") || undefined;
    const year = searchParams.get("year") || undefined;

    const accountIdParams = searchParams.getAll("accountId");
    const accountIds = accountIdParams
      .flatMap((a) => a.split(","))
      .map((a) => a.trim())
      .filter((a) => a && a !== "all");

    const categoryParams = searchParams.getAll("category");
    const categories = categoryParams
      .flatMap((c) => c.split(","))
      .map((c) => c.trim())
      .filter((c) => c && c !== "all");

    const filters: CashflowBreakdownFilters = {
      userId: user.id,
      timeframe,
      month,
      year,
      accountId: accountIds.length === 1 ? accountIds[0] : undefined,
      accountIds: accountIds.length > 0 ? accountIds : undefined,
      category: categories.length === 1 ? categories[0] : undefined,
      categories: categories.length > 0 ? categories : undefined,
    };

    const breakdown = await transactionsService.getCashflowBreakdown(filters);
    return NextResponse.json(breakdown);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch cashflow breakdown:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
