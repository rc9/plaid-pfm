import { NextRequest, NextResponse } from "next/server";
import { requireAuth, setWebAuthnChallengeCookie } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { createPasskeyRegistrationOptions, getRPConfig } from "@/lib/auth/passkey";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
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
    if (isUnauthorizedError(err)) return toUnauthorizedResponse(err);
    console.error("[API] /api/auth/passkey/register-options error:", err);
    return NextResponse.json({ error: err.message || "Failed to generate registration options" }, { status: 500 });
  }
}
