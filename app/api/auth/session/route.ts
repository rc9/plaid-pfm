import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isGoogleAuthEnabled } from "@/lib/auth/google";

export async function GET() {
  const isProduction = process.env.VERCEL_ENV === "production";
  try {
    const current = await getCurrentUser();
    return NextResponse.json({
      authenticated: Boolean(current),
      user: current?.user ?? null,
      googleAuthEnabled: isGoogleAuthEnabled(),
      isProduction,
    });
  } catch (err: any) {
    console.error("[API] /api/auth/session error:", err);
    return NextResponse.json(
      { authenticated: false, user: null, googleAuthEnabled: isGoogleAuthEnabled(), isProduction, error: err.message },
      { status: 500 }
    );
  }
}
