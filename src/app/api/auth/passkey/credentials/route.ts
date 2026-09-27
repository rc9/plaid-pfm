import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const session = await getCurrentUser();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const passkeys = await db.getPasskeysByUserId(session.user.id);
    const sanitized = passkeys.map((p) => ({
      id: p.id,
      name: p.name,
      deviceType: p.device_type,
      backedUp: p.backed_up,
      createdAt: p.created_at,
      lastUsedAt: p.last_used_at,
    }));

    return NextResponse.json({ passkeys: sanitized });
  } catch (err: any) {
    console.error("[API] GET /api/auth/passkey/credentials error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getCurrentUser();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");

    if (!id) {
      try {
        const body = await req.json();
        id = body.id;
      } catch {
        // Ignored
      }
    }

    if (!id) {
      return NextResponse.json({ error: "Missing credential id" }, { status: 400 });
    }

    await db.deletePasskey(id, session.user.id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[API] DELETE /api/auth/passkey/credentials error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
