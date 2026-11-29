import { NextRequest, NextResponse } from "next/server";
import { transactionsService } from "@/services";
import { TransactionFilters } from "@/lib/db/types";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const { searchParams } = new URL(req.url);

    const accountIdsParam = searchParams.get("accountIds");
    const accountIds = accountIdsParam
      ? accountIdsParam
          .split(",")
          .map((id) => id.trim())
          .filter((id) => id && id !== "all")
      : undefined;

    const filters: TransactionFilters = {
      userId: user.id,
      accountId: searchParams.get("accountId") || undefined,
      accountIds: accountIds && accountIds.length > 0 ? accountIds : undefined,
      accountType: searchParams.get("accountType") || undefined,
      search: searchParams.get("search") || undefined,
      category: searchParams.get("category") || undefined,
      type: (searchParams.get("type") as "all" | "expense" | "income") || undefined,
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      transactionIds: searchParams.get("transactionIds")
        ? searchParams
            .get("transactionIds")!
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean)
        : undefined,
      sortBy: (searchParams.get("sortBy") as "date" | "amount" | "name") || "date",
      sortOrder: (searchParams.get("sortOrder") as "asc" | "desc") || "desc",
      limit: searchParams.has("limit") ? parseInt(searchParams.get("limit")!, 10) : 100,
      offset: searchParams.has("offset") ? parseInt(searchParams.get("offset")!, 10) : 0,
    };

    const data = await transactionsService.getTransactions(filters);
    return NextResponse.json(data);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch transactions:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
