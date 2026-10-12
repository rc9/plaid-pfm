import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;
    const body = await req.json();
    const { isPaid, paidDate, isPaidOverridden, paidTransactionIds } = body;

    if (typeof isPaid !== "boolean") {
      return NextResponse.json(
        { error: "isPaid boolean is required" },
        { status: 400 }
      );
    }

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
    console.error("Failed to update bill paid status:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update bill paid status" },
      { status: 500 }
    );
  }
}
