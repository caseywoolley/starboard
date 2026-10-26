import { buildPreloadSnapshot } from "@/lib/preload-snapshot";
import { getAuthUserId } from "@/lib/current-user";
import { gzipSync } from "node:zlib";

/** Gzip the JSON payload explicitly — Next.js does not compress route handler
 *  responses, and this highly repetitive JSON (UUIDs, ISO dates) shrinks ~8x. */
function gzipJson(payload: unknown, status = 200, cache: Record<string, string> = { "Cache-Control": "no-store" }): Response {
  const body = gzipSync(Buffer.from(JSON.stringify(payload)));
  return new Response(new Uint8Array(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Content-Encoding": "gzip",
      ...cache,
    },
  });
}

export async function GET() {
  const userId = await getAuthUserId();
  if (!userId) {
    return gzipJson({ error: "Unauthorized" }, 401);
  }

  try {
    const payload = await buildPreloadSnapshot(userId);
    // Short private cache so several new tabs in a row cost one round trip. Safe
    // because the client always revalidates against /api/preload/version.
    return gzipJson(payload, 200, { "Cache-Control": "private, max-age=15", Vary: "Cookie" });
  } catch (err) {
    // Never let the preload route kill the app with a non-JSON response.
    // Return a minimal but valid payload so the client can still boot from cache.
    console.error("[/api/preload] error (schema drift or DB issue?):", err);
    return gzipJson({
      links: [],
      collections: [],
      facets: [],
      linkFacets: [],
      settings: null,
      domainFavicons: [],
    }, 500);
  }
}
