import { db } from "@/lib/db";
import { links, smartCollections, facetDefinitions, linkFacets, userSettings, domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET() {
  try {
    const [allLinks, allCollections, allFacets, allLinkFacets, settingsRow, allDomainFavicons] = await Promise.all([
      db.select().from(links).where(eq(links.userId, TEMP_USER_ID)).all(),
      db.select().from(smartCollections).where(eq(smartCollections.userId, TEMP_USER_ID)).all(),
      db.select().from(facetDefinitions).where(eq(facetDefinitions.userId, TEMP_USER_ID)).all(),
      db.select().from(linkFacets).all(),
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

    return Response.json({
      links: allLinks,
      collections: allCollections.map((c) => ({
        ...c,
        filterRules: normalizeJson(c.filterRules),
        displaySettings: normalizeJson(c.displaySettings),
        layoutPosition: c.layoutPosition ? normalizeJson(c.layoutPosition) : null,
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
    return Response.json({
      links: [],
      collections: [],
      facets: [],
      linkFacets: [],
      settings: null,
      domainFavicons: [],
    }, { status: 500 });
  }
}
