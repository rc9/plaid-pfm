import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;
    const body = await req.json();

    const rawInput = body.dueDateOverride !== undefined ? body.dueDateOverride : body.dueDate;

    if (rawInput !== null && (typeof rawInput !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(rawInput))) {
      return NextResponse.json(
        { error: "Invalid due date format. Expected YYYY-MM-DD or null" },
        { status: 400 }
      );
    }

    const bill = await billsService.updateBillDueDate(user.id, id, rawInput);

    return NextResponse.json({ success: true, bill });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to update bill due date:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update bill due date" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;

    await billsService.deleteBill(user.id, id);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to delete bill:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete bill" },
      { status: 500 }
    );
  }
}
