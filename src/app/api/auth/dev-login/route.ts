import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createAuthSession } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  try {
    let email = "demo@aurapfm.local";
    let name = "Demo User";

    try {
      const body = await req.json();
      if (body.email) email = body.email;
      if (body.name) name = body.name;
    } catch {
      // Use defaults if empty body
    }

    const user = await db.upsertUser({
      email,
      name,
      image: null,
    });

    const userAgent = req.headers.get("user-agent");
    await createAuthSession(user, userAgent);

    return NextResponse.json({
      success: true,
      user,
    });
  } catch (err: any) {
    console.error("[API] /api/auth/dev-login error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
