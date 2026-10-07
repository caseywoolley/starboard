import { db } from "@/lib/db";
import { links, smartCollections, facetDefinitions, linkFacets, userSettings, domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureDashboards } from "@/lib/dashboards-server";

function normalizeJson(val: unknown): unknown {
  return typeof val === "string" ? JSON.parse(val) : val;
}

/**
 * Build the full /api/preload response shape for a single signed-in user.
 * Note: this is a *snapshot* for the local-first cache layer. The server only
 * supports reads via preload; every write goes through the dedicated API routes
 * which persist to Postgres under the same Clerk user id.
 */
export async function buildPreloadSnapshot(userId: string) {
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
    }).from(links).where(eq(links.userId, userId)).execute(),
    db.select().from(smartCollections).where(eq(smartCollections.userId, userId)).execute(),
    db.select().from(facetDefinitions).where(eq(facetDefinitions.userId, userId)).execute(),
    db.select({
      id: linkFacets.id,
      linkId: linkFacets.linkId,
      facetDefinitionId: linkFacets.facetDefinitionId,
      numericValue: linkFacets.numericValue,
      textContent: linkFacets.textContent,
    }).from(linkFacets).where(eq(linkFacets.userId, userId)).execute(),
    db.select().from(userSettings).where(eq(userSettings.userId, userId)).execute().then((rows) => rows[0]),
    db.select({
      domain: domainFavicons.domain,
      userId: domainFavicons.userId,
      faviconSource: domainFavicons.faviconSource,
      lastFetchedAt: domainFavicons.lastFetchedAt,
      updatedAt: domainFavicons.updatedAt,
    }).from(domainFavicons).where(eq(domainFavicons.userId, userId)).execute(),
  ]);

  let settings: typeof settingsRow | null = settingsRow ?? null;
  if (!settings?.dashboards) {
    const migrated = await ensureDashboards(userId, allCollections).catch((e) => {
      console.error("[preload] dashboard migration failed:", e);
      return null;
    });
    if (migrated) {
      settings = settings ? { ...settings, dashboards: migrated.dashboards } : null;
      for (const c of allCollections) {
        const p = migrated.placements[c.id];
        if (p) Object.assign(c, { dashboardId: p.dashboardId, layoutPosition: p.layoutPosition });
      }
      if (!settings) {
        settings = (await db.select().from(userSettings).where(eq(userSettings.userId, userId)).execute())[0] ?? null;
      }
    }
  }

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
    settings,
    domainFavicons: allDomainFavicons.map((d) => ({ ...d, faviconData: null })),
  };
}