import { gzipSync } from "node:zlib";
import { db } from "@/lib/db";
import { links, smartCollections, facetDefinitions, linkFacets, userSettings, domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

/** Gzip the JSON payload explicitly — Next.js does not compress route handler
 *  responses, and this highly repetitive JSON (UUIDs, ISO dates) shrinks ~8x. */
function gzipJson(payload: unknown, status = 200): Response {
  const body = gzipSync(Buffer.from(JSON.stringify(payload)));
  return new Response(new Uint8Array(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Content-Encoding": "gzip",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET() {
  try {
    const [allLinks, allCollections, allFacets, allLinkFacets, settingsRow, allDomainFavicons] = await Promise.all([
      // Only the columns the client LinkRecord actually uses — no userId,
      // extractedContent, isPublic, etc. riding along in the boot payload.
      db.select({
        id: links.id,
        url: links.url,
        title: links.title,
        originalTitle: links.originalTitle,
        description: links.description,
        faviconUrl: links.faviconUrl,
        capturedAt: links.capturedAt,
        lastVisitedAt: links.lastVisitedAt,
        lastModifiedAt: links.lastModifiedAt,
        visitCount: links.visitCount,
        source: links.source,
      }).from(links).where(eq(links.userId, TEMP_USER_ID)).all(),
      db.select().from(smartCollections).where(eq(smartCollections.userId, TEMP_USER_ID)).all(),
      db.select().from(facetDefinitions).where(eq(facetDefinitions.userId, TEMP_USER_ID)).all(),
      // Only the 5 fields the client LinkFacetRecord uses — full rows carry
      // 5 extra columns that triple the size of the largest payload table.
      db.select({
        id: linkFacets.id,
        linkId: linkFacets.linkId,
        facetDefinitionId: linkFacets.facetDefinitionId,
        numericValue: linkFacets.numericValue,
        textContent: linkFacets.textContent,
      }).from(linkFacets).all(),
      db.select().from(userSettings).where(eq(userSettings.userId, TEMP_USER_ID)).get(),
      // Lightweight favicon metadata only — NO base64 faviconData.
      // Favicons are served as cacheable images via /api/favicon/[domain].
      db.select({
        domain: domainFavicons.domain,
        userId: domainFavicons.userId,
        faviconSource: domainFavicons.faviconSource,
        lastFetchedAt: domainFavicons.lastFetchedAt,
        updatedAt: domainFavicons.updatedAt,
      }).from(domainFavicons).where(eq(domainFavicons.userId, TEMP_USER_ID)).all(),
    ]);

    const normalizeJson = (val: any) => (typeof val === "string" ? JSON.parse(val) : val);

    return gzipJson({
      links: allLinks,
      collections: allCollections.map((c) => ({
        ...c,
        filterRules: normalizeJson(c.filterRules),
        displaySettings: normalizeJson(c.displaySettings),
        layoutPosition: c.layoutPosition ? normalizeJson(c.layoutPosition) : null,
        omnibarTokens: c.omnibarTokens ? normalizeJson(c.omnibarTokens) : [],
      })),
      facets: allFacets,
      linkFacets: allLinkFacets,
      settings: settingsRow ?? null,
      domainFavicons: allDomainFavicons.map((d) => ({ ...d, faviconData: null })),
    });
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
