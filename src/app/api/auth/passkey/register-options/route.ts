import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, setWebAuthnChallengeCookie } from "@/lib/auth/session";
import { createPasskeyRegistrationOptions, getRPConfig } from "@/lib/auth/passkey";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth instanceof NextResponse) return auth;
    const { user } = auth;
    const { rpID } = getRPConfig(req);

    const existingPasskeys = await db.getPasskeysByUserId(user.id);
    const options = await createPasskeyRegistrationOptions(user, existingPasskeys, rpID);

    await setWebAuthnChallengeCookie({
      challenge: options.challenge,
      userId: user.id,
      userEmail: user.email,
      type: "registration",
    });

    return NextResponse.json(options);
  } catch (err: any) {
    console.error("[API] /api/auth/passkey/register-options error:", err);
    return NextResponse.json({ error: err.message || "Failed to generate registration options" }, { status: 500 });
  }
}
