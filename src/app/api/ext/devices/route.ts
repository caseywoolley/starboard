import { NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { getAuthUserId } from "@/lib/current-user";
import { listDevices } from "@/lib/extension-server";

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await initializeDatabase();
  return NextResponse.json({ devices: await listDevices(db, userId) });
}
