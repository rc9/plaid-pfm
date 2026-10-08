import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const notification = await billsService.getTestNotificationPayload(user.id);
    return NextResponse.json({ success: true, notification });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to generate test notification:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate test notification" },
      { status: 500 }
    );
  }
}
