import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { startPairing } from "@/lib/extension-server";
import { readJson } from "@/lib/extension-route";

export async function POST(req: NextRequest) {
  await initializeDatabase();
  const body = await readJson<{ deviceName?: unknown }>(req);
  const name = typeof body?.deviceName === "string" ? body.deviceName : "Browser";
  const pairing = await startPairing(db, name);
  const verificationUrl = new URL(`/extension/connect?code=${encodeURIComponent(pairing.userCode)}`, req.nextUrl.origin).toString();
  return NextResponse.json({ ...pairing, verificationUrl, interval: 2 });
}
