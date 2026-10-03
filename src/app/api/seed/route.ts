import { NextRequest, NextResponse } from "next/server";
import { seedDemoData, seedPlaidOverrideAccounts, SAMPLE_OVERRIDE_ACCOUNTS } from "@/lib/mock-data";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET() {
  return NextResponse.json(SAMPLE_OVERRIDE_ACCOUNTS);
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    let force = true;
    let customData: any = null;
    try {
      const body = await req.json();
      if (typeof body?.force === "boolean") {
        force = body.force;
      }
      if (body?.override_accounts && Array.isArray(body.override_accounts)) {
        customData = body;
      }
    } catch {
      // Body is empty or not JSON, default to force = true
    }

    if (customData) {
      const result = await seedPlaidOverrideAccounts(customData, user.id);
      return NextResponse.json({
        success: true,
        message: `Custom sample data seeded successfully! (${result.accountsCount} accounts, ${result.transactionsCount} transactions)`,
      });
    }

    await seedDemoData(force, user.id);
    return NextResponse.json({ success: true, message: "Demo data seeded successfully!" });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to seed demo data:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
