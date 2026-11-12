import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { isValidationError, isNotFoundError } from "@/lib/errors";

export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    const { id } = await props.params;
    const body = await req.json();

    const rawInput = body.dueDateOverride !== undefined ? body.dueDateOverride : body.dueDate;

    const bill = await billsService.updateBillDueDate(user.id, id, rawInput);

    return NextResponse.json({ success: true, bill });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    if (isValidationError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isNotFoundError(error)) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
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
    if (isValidationError(error)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (isNotFoundError(error)) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("Failed to delete bill:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete bill" },
      { status: 500 }
    );
  }
}
