import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type VerifiedRegistrationResponse,
  type VerifiedAuthenticationResponse,
} from "@simplewebauthn/server";
import { User, PasskeyCredential } from "@/lib/db";

export const RP_NAME = "Aura PFM";

export function getRPConfig(req?: Request): { rpID: string; origin: string } {
  let host = "localhost:3000";
  let proto = "http";

  if (req) {
    host = req.headers.get("x-forwarded-host") || req.headers.get("host") || host;
    proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  }

  // Allow env var overrides
  const rpID = process.env.RP_ID || host.split(":")[0];
  const origin = process.env.APP_ORIGIN || `${proto}://${host}`;

  return { rpID, origin };
}

export async function createPasskeyRegistrationOptions(
  user: User,
  existingPasskeys: PasskeyCredential[] = [],
  rpID: string
) {
  return generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userID: new Uint8Array(Buffer.from(user.id)),
    userName: user.email,
    userDisplayName: user.name || user.email,
    attestationType: "none",
    excludeCredentials: existingPasskeys.map((passkey) => ({
      id: passkey.id,
      transports: passkey.transports ? JSON.parse(passkey.transports) : undefined,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });
}

export async function verifyPasskeyRegistration(
  response: any,
  expectedChallenge: string,
  expectedRPID: string,
  expectedOrigin: string
): Promise<VerifiedRegistrationResponse> {
  return verifyRegistrationResponse({
    response,
    expectedChallenge,
    expectedOrigin,
    expectedRPID,
    requireUserVerification: false, // allow userPresence or userVerification
  });
}

export async function createPasskeyAuthenticationOptions(
  allowedPasskeys?: PasskeyCredential[] | null,
  rpID = "localhost"
) {
  const allowCredentials = allowedPasskeys?.map((passkey) => ({
    id: passkey.id,
    transports: passkey.transports ? JSON.parse(passkey.transports) : undefined,
  }));

  return generateAuthenticationOptions({
    rpID,
    allowCredentials: allowCredentials && allowCredentials.length > 0 ? allowCredentials : undefined,
    userVerification: "preferred",
  });
}

export async function verifyPasskeyAuthentication(
  response: any,
  expectedChallenge: string,
  expectedRPID: string,
  expectedOrigin: string,
  credentialRecord: PasskeyCredential
): Promise<VerifiedAuthenticationResponse> {
  const publicKeyBytes = new Uint8Array(Buffer.from(credentialRecord.public_key, "base64url"));

  return verifyAuthenticationResponse({
    response,
    expectedChallenge,
    expectedOrigin,
    expectedRPID,
    credential: {
      id: credentialRecord.id,
      publicKey: publicKeyBytes,
      counter: credentialRecord.counter,
      transports: credentialRecord.transports ? JSON.parse(credentialRecord.transports) : undefined,
    },
    requireUserVerification: false,
  });
}
