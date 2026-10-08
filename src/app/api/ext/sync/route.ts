import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { applyBookmarkChanges, recordMappings, syncSnapshot, type BookmarkChange } from "@/lib/extension-server";
import { readJson, withDevice } from "@/lib/extension-route";

export const GET = withDevice(async (_req, device) =>
  NextResponse.json(await syncSnapshot(db, device), { headers: { "Cache-Control": "no-store" } }));

export const POST = withDevice(async (req, device) => {
  const body = await readJson<{ changes?: BookmarkChange[]; mappings?: Array<{ browserId: string; linkId: string }> }>(req);
  if (!body || (!Array.isArray(body.changes) && !Array.isArray(body.mappings))) {
    return NextResponse.json({ error: "changes[] or mappings[] required" }, { status: 400 });
  }
  const mapped = Array.isArray(body.mappings) ? await recordMappings(db, device, body.mappings) : 0;
  const results = Array.isArray(body.changes) ? await applyBookmarkChanges(db, device, body.changes) : [];
  return NextResponse.json({ results, mapped });
});
