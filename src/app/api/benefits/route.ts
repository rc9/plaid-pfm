import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const searchParams = req.nextUrl.searchParams;
    const forceRecompute = searchParams.get("recalculate") === "true";

    if (forceRecompute) {
      await db.evaluateAndSaveUserBenefits(user.id);
    }

    let data = await db.getEvaluatedBenefitsDashboard(user.id);

    // If cards are found but none have benefit states evaluated yet, run an initial evaluation
    const hasAnyEvaluatedState = data.cards.some((c) =>
      c.benefits.some((b) => b.lastTransactionDateApplied !== null || b.spentAmount > 0)
    );

    if (!hasAnyEvaluatedState && data.cards.length > 0 && !forceRecompute) {
      await db.evaluateAndSaveUserBenefits(user.id);
      data = await db.getEvaluatedBenefitsDashboard(user.id);
    }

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
    await db.evaluateAndSaveUserBenefits(user.id);
    const data = await db.getEvaluatedBenefitsDashboard(user.id);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to re-evaluate benefits:", error);
    return NextResponse.json({ error: error.message || "Failed to re-evaluate benefits" }, { status: 500 });
  }
}
