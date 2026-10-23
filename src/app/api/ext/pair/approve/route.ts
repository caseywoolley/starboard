import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { getAuthUserId } from "@/lib/current-user";
import { approvePairing } from "@/lib/extension-server";
import { readJson } from "@/lib/extension-route";

export async function POST(req: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await initializeDatabase();
  const body = await readJson<{ userCode?: unknown }>(req);
  if (typeof body?.userCode !== "string") return NextResponse.json({ error: "userCode required" }, { status: 400 });
  const deviceName = await approvePairing(db, userId, body.userCode);
  if (!deviceName) return NextResponse.json({ error: "That code is invalid or has expired" }, { status: 404 });
  return NextResponse.json({ approved: true, deviceName });
}
