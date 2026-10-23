import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildExtensionDelta } from "@/lib/delta-sync";
import { readJson, withDevice } from "@/lib/extension-route";

/** Pulls only the record buckets the extension is missing (or has stale). */
export const POST = withDevice(async (req, device) => {
  const body = await readJson<unknown>(req);
  const result = await buildExtensionDelta(db, device.userId, body);
  if (result.status === "full-reload-required") {
    return NextResponse.json({ error: "full-reload-required" }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(result.body, { headers: { "Cache-Control": "no-store" } });
});
