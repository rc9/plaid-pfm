import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { IdentityAuthError } from "@/domains/users/ports/IdentityProviderPort";

const mockSignInWithEmailPassword = vi.fn();
const mockSignUpWithEmailPassword = vi.fn();
const mockCreateAuthSession = vi.fn();
const mockGetCurrentUser = vi.fn();

vi.mock("@/domains", () => ({
  userService: {
    signInWithEmailPassword: (...args: any[]) => mockSignInWithEmailPassword(...args),
    signUpWithEmailPassword: (...args: any[]) => mockSignUpWithEmailPassword(...args),
  },
}));

vi.mock("@/lib/auth/session", () => ({
  createAuthSession: (...args: any[]) => mockCreateAuthSession(...args),
  getCurrentUser: (...args: any[]) => mockGetCurrentUser(...args),
}));

import { POST as loginPOST } from "./login/route";
import { POST as registerPOST } from "./register/route";
import { GET as sessionGET } from "../session/route";

describe("Email/Password Auth API Routes & Configurable Toggle", () => {
  const originalToggle = process.env.EMAIL_PASSWORD_AUTH_ENABLED;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.EMAIL_PASSWORD_AUTH_ENABLED;
    mockGetCurrentUser.mockResolvedValue(null);
    mockCreateAuthSession.mockResolvedValue({ user: { id: "u1" }, session: { id: "s1" }, jwt: "jwt" });
  });

  afterEach(() => {
    if (originalToggle !== undefined) {
      process.env.EMAIL_PASSWORD_AUTH_ENABLED = originalToggle;
    } else {
      delete process.env.EMAIL_PASSWORD_AUTH_ENABLED;
    }
  });

  it("GET /api/auth/session reports emailPasswordAuthEnabled=true by default and false when disabled", async () => {
    const defaultRes = await sessionGET();
    const defaultJson = await defaultRes.json();
    expect(defaultRes.status).toBe(200);
    expect(defaultJson.emailPasswordAuthEnabled).toBe(true);

    process.env.EMAIL_PASSWORD_AUTH_ENABLED = "false";
    const disabledRes = await sessionGET();
    const disabledJson = await disabledRes.json();
    expect(disabledRes.status).toBe(200);
    expect(disabledJson.emailPasswordAuthEnabled).toBe(false);
  });

  it("POST /api/auth/password/register creates user session and returns 201", async () => {
    const user = { id: "u_new", email: "new@example.com", name: "New User", image: null };
    mockSignUpWithEmailPassword.mockResolvedValue(user);

    const req = new NextRequest("http://localhost:3000/api/auth/password/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "user-agent": "Vitest" },
      body: JSON.stringify({ email: "new@example.com", password: "password-123", name: "New User" }),
    });

    const res = await registerPOST(req);
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.user.email).toBe("new@example.com");
    expect(mockSignUpWithEmailPassword).toHaveBeenCalledWith({
      email: "new@example.com",
      password: "password-123",
      name: "New User",
    });
    expect(mockCreateAuthSession).toHaveBeenCalledWith(user, "Vitest");
  });

  it("POST /api/auth/password/login authenticates user and creates session", async () => {
    const user = { id: "u_1", email: "user@example.com", name: "User", image: null };
    mockSignInWithEmailPassword.mockResolvedValue(user);

    const req = new NextRequest("http://localhost:3000/api/auth/password/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "user@example.com", password: "password-123" }),
    });

    const res = await loginPOST(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.user.id).toBe("u_1");
    expect(mockCreateAuthSession).toHaveBeenCalledWith(user, null);
  });

  it("POST /api/auth/password/login maps IdentityAuthError status codes", async () => {
    mockSignInWithEmailPassword.mockRejectedValue(
      new IdentityAuthError("Invalid email or password", 401)
    );

    const req = new NextRequest("http://localhost:3000/api/auth/password/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "user@example.com", password: "wrong" }),
    });

    const res = await loginPOST(req);
    const json = await res.json();
    expect(res.status).toBe(401);
    expect(json.success).toBe(false);
    expect(json.error).toBe("Invalid email or password");
    expect(mockCreateAuthSession).not.toHaveBeenCalled();
  });

  it("blocks login and registration with 403 when EMAIL_PASSWORD_AUTH_ENABLED=false", async () => {
    process.env.EMAIL_PASSWORD_AUTH_ENABLED = "false";

    const loginReq = new NextRequest("http://localhost:3000/api/auth/password/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "user@example.com", password: "password-123" }),
    });
    const loginRes = await loginPOST(loginReq);
    expect(loginRes.status).toBe(403);

    const regReq = new NextRequest("http://localhost:3000/api/auth/password/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "user@example.com", password: "password-123" }),
    });
    const regRes = await registerPOST(regReq);
    expect(regRes.status).toBe(403);
    expect(mockSignInWithEmailPassword).not.toHaveBeenCalled();
    expect(mockSignUpWithEmailPassword).not.toHaveBeenCalled();
  });
});
