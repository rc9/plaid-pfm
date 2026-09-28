import { NextRequest, NextResponse } from "next/server";
import { seedDemoData } from "@/lib/mock-data";
import { requireAuth } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    let force = true;
    try {
      const body = await req.json();
      if (typeof body?.force === "boolean") {
        force = body.force;
      }
    } catch {
      // Body is empty or not JSON, default to force = true
    }

    await seedDemoData(force, user.id);
    return NextResponse.json({ success: true, message: "Demo data seeded successfully!" });
  } catch (error: any) {
    if (isUnauthorizedError(error)) return toUnauthorizedResponse(error);
    console.error("Failed to seed demo data:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
