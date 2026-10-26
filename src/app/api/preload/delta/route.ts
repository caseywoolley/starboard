import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getAuthUserId } from "@/lib/current-user";
import { buildPreloadDelta } from "@/lib/delta-sync";

/**
 * Returns only the buckets whose content changed since the client's last sync.
 * A malformed body or a schema mismatch asks the client to fall back to the
 * full /api/preload snapshot.
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }

  try {
    const result = await buildPreloadDelta(db, userId, body);
    if (result.status === "full-reload-required") {
      return Response.json({ error: "full-reload-required" }, { status: 409, headers: { "Cache-Control": "no-store" } });
    }
    return Response.json(result.body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[/api/preload/delta] error (schema drift or DB issue?):", err);
    return Response.json({ error: "Internal Server Error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
