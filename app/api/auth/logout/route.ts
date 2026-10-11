import { NextResponse } from "next/server";
import { destroyAuthSession } from "@/lib/auth/session";

export async function POST() {
  try {
    await destroyAuthSession();
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[API] /api/auth/logout error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
