import { NextRequest, NextResponse } from "next/server";
import { benefitsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { screenCache } from "@/lib/cache/screen-cache";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const searchParams = req.nextUrl.searchParams;
    const forceRecompute = searchParams.get("recalculate") === "true";

    if (forceRecompute) {
      screenCache.invalidateScreen(user.id, "benefits");
      await benefitsService.evaluateAllUserBenefits(user.id);
    } else if (!screenCache.has(user.id, "benefits")) {
      // Check if benefits should be reloaded by comparing benefit update timestamp to latest account transaction
      await benefitsService.checkAndReloadUserBenefits(user.id);
    }

    const data = await benefitsService.getEvaluatedBenefitsDashboard(user.id);

    return NextResponse.json(data);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to fetch benefits:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch benefits" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await benefitsService.evaluateAllUserBenefits(user.id);
    const data = await benefitsService.getEvaluatedBenefitsDashboard(user.id);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to re-evaluate benefits:", error);
    return NextResponse.json({ error: error.message || "Failed to re-evaluate benefits" }, { status: 500 });
  }
}
