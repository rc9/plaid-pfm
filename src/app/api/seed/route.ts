import { NextRequest, NextResponse } from "next/server";
import { seedDemoData } from "@/lib/mock-data";
import { authenticateRequest } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth instanceof NextResponse) return auth;
    const { user } = auth;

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
    console.error("Failed to seed demo data:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
