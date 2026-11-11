import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { isValidationError, isNotFoundError } from "@/lib/errors";

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;
    const body = await req.json();
    const { isPaid, paidDate, isPaidOverridden, paidTransactionIds } = body;

    const bill = await billsService.markBillPaid(
      user.id,
      id,
      isPaid,
      paidDate,
      isPaidOverridden !== undefined ? isPaidOverridden : true,
      paidTransactionIds
    );

    return NextResponse.json({ success: true, bill });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    if (isValidationError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isNotFoundError(error)) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("Failed to update bill paid status:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update bill paid status" },
      { status: 500 }
    );
  }
}
