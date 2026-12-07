import { NextRequest, NextResponse } from "next/server";
import { userService } from "@/domains";
import { IdentityAuthError } from "@/domains/users/ports/IdentityProviderPort";
import { isEmailPasswordAuthEnabled } from "@/lib/auth/password";
import { createAuthSession } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  if (!isEmailPasswordAuthEnabled()) {
    return NextResponse.json(
      { success: false, error: "Email and password registration is disabled" },
      { status: 403 }
    );
  }

  let body: { email?: unknown; password?: unknown; name?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid request payload" },
      { status: 400 }
    );
  }

  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name : null;

  try {
    const user = await userService.signUpWithEmailPassword({
      email,
      password,
      name,
    });
    const userAgent = req.headers.get("user-agent");
    await createAuthSession(user, userAgent);

    return NextResponse.json(
      {
        success: true,
        user,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof IdentityAuthError) {
      return NextResponse.json(
        { success: false, error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("[API] /api/auth/password/register error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create account" },
      { status: 500 }
    );
  }
}
