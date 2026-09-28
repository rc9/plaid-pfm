import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { TransactionFilters } from "@/lib/db/types";
import { authenticateRequest } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth instanceof NextResponse) return auth;
    const { user } = auth;

    const { searchParams } = new URL(req.url);

    const filters: TransactionFilters = {
      userId: user.id,
      accountId: searchParams.get("accountId") || undefined,
      accountType: searchParams.get("accountType") || undefined,
      search: searchParams.get("search") || undefined,
      category: searchParams.get("category") || undefined,
      type: (searchParams.get("type") as "all" | "expense" | "income") || undefined,
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      sortBy: (searchParams.get("sortBy") as "date" | "amount" | "name") || "date",
      sortOrder: (searchParams.get("sortOrder") as "asc" | "desc") || "desc",
      limit: searchParams.has("limit") ? parseInt(searchParams.get("limit")!, 10) : 100,
      offset: searchParams.has("offset") ? parseInt(searchParams.get("offset")!, 10) : 0,
    };

    const data = await db.getTransactions(filters);
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Failed to fetch transactions:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
