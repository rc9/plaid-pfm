import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeGoogleCodeForUser } from "@/lib/auth/google";
import { getRPConfig } from "@/lib/auth/passkey";
import { createAuthSession } from "@/lib/auth/session";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  const { origin } = getRPConfig(req);
  const searchParams = req.nextUrl.searchParams;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  if (error) {
    console.error("[Google Callback] Google OAuth returned error:", error);
    return NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${origin}/?auth_error=missing_code_or_state`);
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get("google_oauth_state")?.value;
  cookieStore.delete("google_oauth_state");

  if (!savedState || savedState !== state) {
    console.error("[Google Callback] State mismatch error");
    return NextResponse.redirect(`${origin}/?auth_error=state_mismatch`);
  }

  try {
    const googleUser = await exchangeGoogleCodeForUser(code, origin);

    const user = await db.upsertUser({
      email: googleUser.email.toLowerCase(),
      name: googleUser.name || null,
      image: googleUser.picture || null,
    });

    const userAgent = req.headers.get("user-agent");
    await createAuthSession(user, userAgent);

    return NextResponse.redirect(`${origin}/?auth=google_success`);
  } catch (err: any) {
    console.error("[Google Callback] Failed to complete Google OAuth:", err);
    return NextResponse.redirect(`${origin}/?auth_error=${encodeURIComponent(err.message || "oauth_failed")}`);
  }
}
