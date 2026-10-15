import { db } from "@/lib/db";
import { getAuthUserId } from "@/lib/current-user";
import { DELTA_SCHEMA_VERSION, getPreloadTokens } from "@/lib/delta-sync";

/**
 * Tiny "did anything change?" probe. Tokens are computed inside one consistent
 * Postgres snapshot, so a client that sees them unchanged can skip /api/preload
 * entirely (and a stale token only delays an update by the cache TTL).
 */
export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const tokens = await getPreloadTokens(db, userId);
    return Response.json(
      { schema: DELTA_SCHEMA_VERSION, tokens },
      { headers: { "Cache-Control": "private, max-age=10", Vary: "Cookie" } },
    );
  } catch (err) {
    console.error("[/api/preload/version] error (schema drift or DB issue?):", err);
    return Response.json({ error: "Internal Server Error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
