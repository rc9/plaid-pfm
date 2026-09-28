import { NextRequest, NextResponse } from "next/server";
import { requireAuth, getAndClearWebAuthnChallengeCookie } from "@/lib/auth/session";
import { isUnauthorizedError, toUnauthorizedResponse } from "@/lib/auth/http";
import { verifyPasskeyRegistration, getRPConfig } from "@/lib/auth/passkey";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);

    const challengeData = await getAndClearWebAuthnChallengeCookie();
    if (!challengeData || challengeData.type !== "registration" || !challengeData.challenge) {
      return NextResponse.json({ error: "Registration challenge expired or invalid. Please try again." }, { status: 400 });
    }

    const body = await req.json();
    const { response, deviceName } = body;

    if (!response) {
      return NextResponse.json({ error: "Missing registration response" }, { status: 400 });
    }

    const { rpID, origin } = getRPConfig(req);

    const verification = await verifyPasskeyRegistration(
      response,
      challengeData.challenge,
      rpID,
      origin
    );

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ error: "Passkey registration verification failed" }, { status: 400 });
    }

    const { credential, credentialDeviceType, credentialBackedUp, aaguid } = verification.registrationInfo;
    const publicKeyBase64 = Buffer.from(credential.publicKey).toString("base64url");

    // Extract transports if passed in response
    const transports = response.response?.transports
      ? JSON.stringify(response.response.transports)
      : null;

    const nickname =
      deviceName ||
      (credentialDeviceType === "multiDevice"
        ? "Passkey (Synced / iCloud Keychain)"
        : "Device Authenticator (Face ID / Touch ID)");

    await db.savePasskey({
      id: credential.id,
      user_id: user.id,
      public_key: publicKeyBase64,
      counter: credential.counter,
      device_type: credentialDeviceType ?? null,
      backed_up: credentialBackedUp ?? false,
      transports,
      aaguid: aaguid || null,
      name: nickname,
    });

    return NextResponse.json({
      verified: true,
      credentialId: credential.id,
      name: nickname,
    });
  } catch (err: any) {
    if (isUnauthorizedError(err)) return toUnauthorizedResponse(err);
    console.error("[API] /api/auth/passkey/register-verify error:", err);
    return NextResponse.json({ error: err.message || "Failed to verify passkey registration" }, { status: 500 });
  }
}
