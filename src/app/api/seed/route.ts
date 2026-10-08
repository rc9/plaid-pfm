import { NextRequest, NextResponse } from "next/server";
import { seedService } from "@/services";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function GET() {
  return NextResponse.json(seedService.getSampleOverrideAccounts());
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

    const result = await seedService.seedUserData(user.id, { force, customData });
    return NextResponse.json(result);
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to seed demo data:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
