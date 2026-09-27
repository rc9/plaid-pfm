import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import crypto from "crypto";
import { db, User, Session } from "@/lib/db";

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  "aura-pfm-session-secret-key-min-32-chars-long-development-placeholder";
const encodedKey = new TextEncoder().encode(SESSION_SECRET);

const SESSION_COOKIE_NAME = "aura_session";
const CHALLENGE_COOKIE_NAME = "aura_webauthn_challenge";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const CHALLENGE_MAX_AGE_SECONDS = 5 * 60; // 5 minutes

export interface SessionJwtPayload {
  userId: string;
  email: string;
  name: string | null;
  image: string | null;
  sessionId: string;
  token: string;
  exp?: number;
  iat?: number;
}

export async function signSessionJwt(
  payload: Omit<SessionJwtPayload, "exp" | "iat">,
  expiresIn = "30d"
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(encodedKey);
}

export async function verifySessionJwt(jwt: string): Promise<SessionJwtPayload | null> {
  try {
    const { payload } = await jwtVerify(jwt, encodedKey, {
      algorithms: ["HS256"],
    });
    return payload as unknown as SessionJwtPayload;
  } catch {
    return null;
  }
}

export async function createAuthSession(
  user: User,
  userAgent?: string | null
): Promise<{ user: User; session: Session; jwt: string }> {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  const session = await db.createSession({
    userId: user.id,
    token,
    expiresAt,
    userAgent: userAgent ?? null,
  });

  const jwt = await signSessionJwt({
    userId: user.id,
    email: user.email,
    name: user.name ?? null,
    image: user.image ?? null,
    sessionId: session.id,
    token: session.token,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return { user, session, jwt };
}

export async function getCurrentUser(): Promise<{ user: User; session: Session } | null> {
  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(SESSION_COOKIE_NAME);
    if (!cookie?.value) return null;

    const payload = await verifySessionJwt(cookie.value);
    if (!payload?.userId) return null;

    // Verify session from DB for validity & revocation support
    const sessionWithUser = await db.getSessionByToken(payload.token);

    if (!sessionWithUser) {
      // If DB session expired or cleaned up, check user directly if valid JWT
      const user = await db.getUserById(payload.userId);
      if (!user) return null;
      // Re-create a light session
      const newSession = await db.createSession({
        userId: user.id,
        token: payload.token || crypto.randomBytes(32).toString("hex"),
        expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
      });
      return { user, session: newSession };
    }

    // Check expiry
    const expiresDate = new Date(sessionWithUser.expires_at);
    if (expiresDate.getTime() < Date.now()) {
      await db.deleteSession(payload.token);
      cookieStore.delete(SESSION_COOKIE_NAME);
      return null;
    }

    return {
      user: sessionWithUser.user,
      session: sessionWithUser,
    };
  } catch (err) {
    console.error("[Session] Error checking current user:", err);
    return null;
  }
}

export async function destroyAuthSession(): Promise<void> {
  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(SESSION_COOKIE_NAME);
    if (cookie?.value) {
      const payload = await verifySessionJwt(cookie.value);
      if (payload?.token) {
        await db.deleteSession(payload.token);
      }
    }
    cookieStore.delete(SESSION_COOKIE_NAME);
  } catch (err) {
    console.error("[Session] Error destroying session:", err);
  }
}

// --- WebAuthn Temporary Challenge Storage in Cookie ---
export interface ChallengePayload {
  challenge: string;
  userId?: string;
  userEmail?: string;
  type: "registration" | "authentication";
  exp?: number;
}

export async function setWebAuthnChallengeCookie(payload: Omit<ChallengePayload, "exp">): Promise<void> {
  const jwt = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${CHALLENGE_MAX_AGE_SECONDS}s`)
    .sign(encodedKey);

  const cookieStore = await cookies();
  cookieStore.set(CHALLENGE_COOKIE_NAME, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CHALLENGE_MAX_AGE_SECONDS,
  });
}

export async function getAndClearWebAuthnChallengeCookie(): Promise<ChallengePayload | null> {
  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(CHALLENGE_COOKIE_NAME);
    if (!cookie?.value) return null;

    const { payload } = await jwtVerify(cookie.value, encodedKey, {
      algorithms: ["HS256"],
    });

    // Clear challenge after single use
    cookieStore.delete(CHALLENGE_COOKIE_NAME);

    return payload as unknown as ChallengePayload;
  } catch {
    return null;
  }
}
