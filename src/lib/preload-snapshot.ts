import { db } from "@/lib/db";
import { links, linkFacets, domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  computePreloadSync,
  domainFaviconRowShape,
  linkFacetRowShape,
  linkRowShape,
  loadSmallTables,
  shapeSmallPayload,
  READ_TX,
  type PreloadSync,
} from "@/lib/delta-sync";
import type { StarboardDb } from "@/lib/db";

/**
 * Build the full /api/preload response shape for a single signed-in user.
 * Note: this is a *snapshot* for the local-first cache layer. The server only
 * supports reads via preload; every write goes through the dedicated API routes
 * which persist to Postgres under the same Clerk user id.
 *
 * The six reads plus the `sync` fingerprint tokens run in ONE repeatable-read,
 * read-only transaction so the tokens always describe exactly the rows
 * returned. The `ensureDashboards` migration is a write and runs afterwards.
 */
export async function buildPreloadSnapshotFor(database: StarboardDb, userId: string) {
  const { allLinks, allLinkFacets, allDomainFavicons, smallTables, sync } = await database.transaction(
    async (tx) => {
      const t = tx as unknown as StarboardDb;
      const [allLinks, allLinkFacets, allDomainFavicons, smallTables, sync] = await Promise.all([
        t.select(linkRowShape).from(links).where(eq(links.userId, userId)).execute(),
        t.select(linkFacetRowShape).from(linkFacets).where(eq(linkFacets.userId, userId)).execute(),
        t.select(domainFaviconRowShape).from(domainFavicons).where(eq(domainFavicons.userId, userId)).execute(),
        loadSmallTables(t, userId),
        computePreloadSync(t, userId),
      ]);
      return { allLinks, allLinkFacets, allDomainFavicons, smallTables, sync };
    },
    READ_TX,
  );

  const small = await shapeSmallPayload(database, userId, smallTables);

  return {
    links: allLinks,
    collections: small.collections,
    facets: small.facets,
    linkFacets: allLinkFacets,
    settings: small.settings,
    domainFavicons: allDomainFavicons.map((d) => ({ ...d, faviconData: null })),
    sync,
  };
}

export type PreloadSnapshot = Awaited<ReturnType<typeof buildPreloadSnapshotFor>>;
export type { PreloadSync };

export async function buildPreloadSnapshot(userId: string) {
  return buildPreloadSnapshotFor(db, userId);
}
