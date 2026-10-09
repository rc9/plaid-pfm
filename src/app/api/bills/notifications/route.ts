import { NextRequest, NextResponse } from "next/server";
import { billsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const settings = await billsService.getNotificationSettings(user.id);
    return NextResponse.json(settings);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch bill notification settings:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch notification settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const body = await req.json();
    const { enabled, leadDays, notifyOnDueDate, pushSubscription } = body;

    const settings = await billsService.updateNotificationSettings(user.id, {
      enabled: enabled !== undefined ? Boolean(enabled) : undefined,
      leadDays: leadDays !== undefined ? Number(leadDays) : undefined,
      notifyOnDueDate:
        notifyOnDueDate !== undefined ? Boolean(notifyOnDueDate) : undefined,
      pushSubscription:
        pushSubscription !== undefined ? pushSubscription : undefined,
    });

    return NextResponse.json({ success: true, settings });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to update bill notification settings:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update notification settings" },
      { status: 500 }
    );
  }
}
