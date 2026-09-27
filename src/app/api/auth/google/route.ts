import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { getGoogleOAuthUrl, isGoogleAuthEnabled } from "@/lib/auth/google";
import { getRPConfig } from "@/lib/auth/passkey";

export async function GET(req: NextRequest) {
  if (!isGoogleAuthEnabled()) {
    return NextResponse.json(
      {
        error: "Google OAuth is not configured. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment.",
      },
      { status: 400 }
    );
  }

  const { origin } = getRPConfig(req);
  const state = crypto.randomBytes(16).toString("hex");

  const cookieStore = await cookies();
  cookieStore.set("google_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60, // 10 minutes
  });

  const authUrl = getGoogleOAuthUrl(origin, state);
  return NextResponse.redirect(authUrl);
}
