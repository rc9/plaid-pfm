import { NextResponse } from "next/server";
import { seedDemoData } from "@/lib/mock-data";

export async function POST() {
  try {
    await seedDemoData();
    return NextResponse.json({ success: true, message: "Demo data seeded successfully!" });
  } catch (error: any) {
    console.error("Failed to seed demo data:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
