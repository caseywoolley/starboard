import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { claimPairing } from "@/lib/extension-server";
import { readJson } from "@/lib/extension-route";

export async function POST(req: NextRequest) {
  await initializeDatabase();
  const body = await readJson<{ deviceCode?: unknown }>(req);
  if (typeof body?.deviceCode !== "string") return NextResponse.json({ error: "deviceCode required" }, { status: 400 });
  const result = await claimPairing(db, body.deviceCode);
  return NextResponse.json(result, { status: result.status === "expired" ? 410 : 200, headers: { "Cache-Control": "no-store" } });
}
