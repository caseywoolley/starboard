import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { recordVisits, type VisitInput } from "@/lib/extension-server";
import { readJson, withDevice } from "@/lib/extension-route";

export const POST = withDevice(async (req, device) => {
  const body = await readJson<{ visits?: VisitInput[] }>(req);
  if (!Array.isArray(body?.visits)) return NextResponse.json({ error: "visits[] required" }, { status: 400 });
  const updated = await recordVisits(db, device.userId, body.visits);
  return NextResponse.json({ updated });
});
