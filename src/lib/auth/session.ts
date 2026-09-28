import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import crypto from "crypto";
import { db, User, Session } from "@/lib/db";

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  "ego-pfm-session-secret-key-min-32-chars-long-development-placeholder";
const encodedKey = new TextEncoder().encode(SESSION_SECRET);

const SESSION_COOKIE_NAME = "ego_session";
const CHALLENGE_COOKIE_NAME = "ego_webauthn_challenge";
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
  } catch (err: any) {
    if (err?.message?.includes("request scope") || err?.digest?.includes("DYNAMIC_SERVER_USAGE")) {
      return null;
    }
    console.error("[Session] Error checking current user:", err);
    return null;
  }
}

export async function getAuthenticatedUser(
  req?: Request
): Promise<{ user: User; session: Session } | null> {
  try {
    let tokenStr: string | null = null;

    if (req) {
      const authHeader = req.headers.get("authorization");
      if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
        tokenStr = authHeader.slice(7).trim();
      } else if (req.headers.get("x-auth-token")) {
        tokenStr = req.headers.get("x-auth-token")!.trim();
      } else {
        const cookieHeader = req.headers.get("cookie");
        if (cookieHeader) {
          const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
          if (match) {
            tokenStr = decodeURIComponent(match[1].trim());
          }
        }
      }
    }

    if (tokenStr) {
      // 1. Try to verify as JWT
      const jwtPayload = await verifySessionJwt(tokenStr);
      if (jwtPayload?.userId) {
        if (jwtPayload.token) {
          const sessionWithUser = await db.getSessionByToken(jwtPayload.token);
          if (sessionWithUser) {
            return { user: sessionWithUser.user, session: sessionWithUser };
          }
        }
        const user = await db.getUserById(jwtPayload.userId);
        if (user) {
          return {
            user,
            session: {
              id: jwtPayload.sessionId || "sess_token",
              user_id: user.id,
              token: jwtPayload.token || tokenStr,
              expires_at: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString(),
              created_at: new Date().toISOString(),
            },
          };
        }
      }

      // 2. Try to verify as direct DB session token
      const sessionWithUser = await db.getSessionByToken(tokenStr);
      if (sessionWithUser) {
        return { user: sessionWithUser.user, session: sessionWithUser };
      }
    }

    // 3. Fall back to cookie-based session
    return await getCurrentUser();
  } catch (err) {
    console.error("[Session] Error resolving authenticated user:", err);
    return null;
  }
}

export async function authenticateRequest(
  req?: Request
): Promise<{ user: User; session: Session } | import("next/server").NextResponse> {
  const auth = await getAuthenticatedUser(req);
  if (!auth?.user) {
    const { NextResponse } = await import("next/server");
    return NextResponse.json(
      { error: "Unauthorized: Valid authentication token is required" },
      { status: 401 }
    );
  }
  return auth;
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
