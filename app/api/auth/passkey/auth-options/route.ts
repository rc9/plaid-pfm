import { NextRequest, NextResponse } from "next/server";
import { setWebAuthnChallengeCookie } from "@/lib/auth/session";
import { createPasskeyAuthenticationOptions, getRPConfig } from "@/lib/auth/passkey";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    let email: string | undefined;
    try {
      const body = await req.json();
      if (body.email) email = String(body.email).trim().toLowerCase();
    } catch {
      // Body may be empty for discoverable credential / autofill / direct passkey
    }

    const { rpID } = getRPConfig(req);

    let allowedPasskeys = null;
    if (email) {
      const user = await db.getUserByEmail(email);
      if (user) {
        allowedPasskeys = await db.getPasskeysByUserId(user.id);
      }
    }

    const options = await createPasskeyAuthenticationOptions(allowedPasskeys, rpID);

    await setWebAuthnChallengeCookie({
      challenge: options.challenge,
      userEmail: email,
      type: "authentication",
    });

    return NextResponse.json(options);
  } catch (err: any) {
    console.error("[API] /api/auth/passkey/auth-options error:", err);
    return NextResponse.json({ error: err.message || "Failed to generate authentication options" }, { status: 500 });
  }
}
