import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isGoogleAuthEnabled } from "@/lib/auth/google";

export async function GET() {
  try {
    const current = await getCurrentUser();
    return NextResponse.json({
      authenticated: Boolean(current),
      user: current?.user ?? null,
      googleAuthEnabled: isGoogleAuthEnabled(),
    });
  } catch (err: any) {
    console.error("[API] /api/auth/session error:", err);
    return NextResponse.json(
      { authenticated: false, user: null, googleAuthEnabled: isGoogleAuthEnabled(), error: err.message },
      { status: 500 }
    );
  }
}
