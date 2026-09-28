import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateRequest } from "@/lib/auth/session";

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth instanceof NextResponse) return auth;
    const { user } = auth;

    const accounts = await db.getAccounts({ userId: user.id });
    const links = await db.getPlaidLinks(user.id);
    return NextResponse.json({ accounts, links });
  } catch (error: any) {
    console.error("Failed to fetch accounts:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
