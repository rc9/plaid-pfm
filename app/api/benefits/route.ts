import { NextRequest, NextResponse } from "next/server";
import { benefitsService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { screenCache } from "@/lib/cache/screen-cache";
import { withSpan } from "@/lib/tracing";

export async function GET(req: NextRequest) {
  return withSpan("api.benefits.get", async (span) => {
    try {
      const { user } = await requireAuth(req);
      span.setAttribute("user.id", user.id);

      const searchParams = req.nextUrl.searchParams;
      const forceRecompute = searchParams.get("recalculate") === "true";
      span.setAttribute("benefits.force_recompute", forceRecompute);

      let cacheHit = false;
      if (forceRecompute) {
        screenCache.invalidateScreen(user.id, "benefits");
        await benefitsService.evaluateAllUserBenefits(user.id);
      } else if (screenCache.has(user.id, "benefits")) {
        cacheHit = true;
      } else {
        // Assume existing account_benefit_states rows are up-to-date (updated during Plaid re-sync);
        // only inspect transactions to compute and persist rows that do not yet exist.
        await benefitsService.ensureMissingUserBenefitStates(user.id);
      }

      span.setAttribute("cache.hit", cacheHit);

      const data = await benefitsService.getEvaluatedBenefitsDashboard(user.id);

      return NextResponse.json(data);
    } catch (error: any) {
      if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
      console.error("Failed to fetch benefits:", error);
      return NextResponse.json({ error: error.message || "Failed to fetch benefits" }, { status: 500 });
    }
  });
}

export async function POST(req: NextRequest) {
  return withSpan("api.benefits.post", async (span) => {
    try {
      const { user } = await requireAuth(req);
      span.setAttribute("user.id", user.id);

      screenCache.invalidateScreen(user.id, "benefits");
      await benefitsService.evaluateAllUserBenefits(user.id);
      const data = await benefitsService.getEvaluatedBenefitsDashboard(user.id);
      return NextResponse.json({ success: true, data });
    } catch (error: any) {
      if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
      console.error("Failed to re-evaluate benefits:", error);
      return NextResponse.json({ error: error.message || "Failed to re-evaluate benefits" }, { status: 500 });
    }
  });
}
