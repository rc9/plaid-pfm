import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, setWebAuthnChallengeCookie } from "@/lib/auth/session";
import { createPasskeyRegistrationOptions, getRPConfig } from "@/lib/auth/passkey";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const session = await getCurrentUser();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized: Please sign in before registering a passkey" }, { status: 401 });
    }

    const { user } = session;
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
