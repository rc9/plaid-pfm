import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const accounts = await db.getAccounts();
    const items = await db.getPlaidItems();
    return NextResponse.json({ accounts, items });
  } catch (error: any) {
    console.error("Failed to fetch accounts:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
