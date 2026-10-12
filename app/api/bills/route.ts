import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const searchParams = req.nextUrl.searchParams;
    const month = searchParams.get("month") || undefined;

    const data = await billsService.getBillsCalendar(user.id, month);
    return NextResponse.json(data);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch bills calendar:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch bills calendar" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const body = await req.json();

    const {
      id,
      accountId,
      name,
      statementAmount,
      minimumAmountDue,
      dueDate,
      isPaid,
      paidDate,
      isPaidOverridden,
      paidTransactionIds,
      autoPayEnabled,
      category,
      notes,
    } = body;

    if (!name || !dueDate || statementAmount === undefined) {
      return NextResponse.json(
        { error: "Name, dueDate, and statementAmount are required" },
        { status: 400 }
      );
    }

    const bill = await billsService.upsertBill(user.id, {
      id,
      accountId: accountId || null,
      name,
      statementAmount: Number(statementAmount),
      minimumAmountDue: minimumAmountDue !== undefined && minimumAmountDue !== null ? Number(minimumAmountDue) : null,
      dueDate,
      isPaid: Boolean(isPaid),
      paidDate: paidDate || null,
      isPaidOverridden: isPaidOverridden !== undefined ? Boolean(isPaidOverridden) : (isPaid !== undefined ? true : undefined),
      paidTransactionIds: Array.isArray(paidTransactionIds) ? paidTransactionIds : undefined,
      autoPayEnabled: Boolean(autoPayEnabled),
      category: category || "Other",
      notes: notes || null,
    });

    return NextResponse.json({ success: true, bill });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to upsert bill:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save bill" },
      { status: 500 }
    );
  }
}
