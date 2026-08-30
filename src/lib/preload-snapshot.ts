import { db } from "@/lib/db";
import { links, smartCollections, facetDefinitions, linkFacets, userSettings, domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

function normalizeJson(val: any) {
  return typeof val === "string" ? JSON.parse(val) : val;
}

/**
 * Build the full /api/preload response shape directly from sqlite.
 * Shared by the preload route and the Starmarks import route (which returns
 * the freshly-imported snapshot so the client can store it locally).
 */
export async function buildPreloadSnapshot() {
  const [allLinks, allCollections, allFacets, allLinkFacets, settingsRow, allDomainFavicons] = await Promise.all([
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
    db.select({
      id: linkFacets.id,
      linkId: linkFacets.linkId,
      facetDefinitionId: linkFacets.facetDefinitionId,
      numericValue: linkFacets.numericValue,
      textContent: linkFacets.textContent,
    }).from(linkFacets).all(),
    db.select().from(userSettings).where(eq(userSettings.userId, TEMP_USER_ID)).get(),
    db.select({
      domain: domainFavicons.domain,
      userId: domainFavicons.userId,
      faviconSource: domainFavicons.faviconSource,
      lastFetchedAt: domainFavicons.lastFetchedAt,
      updatedAt: domainFavicons.updatedAt,
    }).from(domainFavicons).where(eq(domainFavicons.userId, TEMP_USER_ID)).all(),
  ]);

  return {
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
  };
}
