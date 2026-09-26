import { NextRequest, NextResponse } from "next/server";
import { getAndClearWebAuthnChallengeCookie, createAuthSession } from "@/lib/auth/session";
import { verifyPasskeyAuthentication, getRPConfig } from "@/lib/auth/passkey";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const challengeData = await getAndClearWebAuthnChallengeCookie();
    if (!challengeData || challengeData.type !== "authentication" || !challengeData.challenge) {
      return NextResponse.json({ error: "Authentication challenge expired or invalid. Please try again." }, { status: 400 });
    }

    const body = await req.json();
    const { response } = body;

    if (!response?.id) {
      return NextResponse.json({ error: "Missing authentication response id" }, { status: 400 });
    }

    // Lookup passkey credential by ID
    const credential = await db.getPasskeyById(response.id);
    if (!credential) {
      return NextResponse.json({ error: "Passkey credential not found or not registered on this device" }, { status: 404 });
    }

    const { rpID, origin } = getRPConfig(req);

    const verification = await verifyPasskeyAuthentication(
      response,
      challengeData.challenge,
      rpID,
      origin,
      credential
    );

    if (!verification.verified) {
      return NextResponse.json({ error: "Passkey verification failed" }, { status: 400 });
    }

    // Update credential counter
    await db.updatePasskeyCounter(credential.id, verification.authenticationInfo.newCounter);

    // Retrieve user and create session
    const user = await db.getUserById(credential.user_id);
    if (!user) {
      return NextResponse.json({ error: "User account associated with this passkey was not found" }, { status: 404 });
    }

    const userAgent = req.headers.get("user-agent");
    await createAuthSession(user, userAgent);

    return NextResponse.json({
      verified: true,
      user,
    });
  } catch (err: any) {
    console.error("[API] /api/auth/passkey/auth-verify error:", err);
    return NextResponse.json({ error: err.message || "Failed to verify passkey authentication" }, { status: 500 });
  }
}
