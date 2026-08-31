import { NextRequest, NextResponse } from "next/server";
import { db, initializeDatabase } from "@/lib/db";
import { links, smartCollections, facetDefinitions, linkFacets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthUserId } from "@/lib/current-user";

const LINK_SOURCES = new Set([
  "extension",
  "import_twitter",
  "import_reddit",
  "import_starmarks",
  "manual",
  "api",
]);

// Bulk upsert of local library rows to Neon under the authenticated user.
// Used after a signed-in /api/preload returns rows we have locally but Neon
// lacks, so a second device (e.g. iPhone) sees them on its next preload.
// The client chunks large libraries into a few requests — never thousands of
// sequential POST /api/links.
export async function POST(request: NextRequest) {
  const userId = await getAuthUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await initializeDatabase();

    const body = await request.json();
    const incomingLinks: any[] = Array.isArray(body.links) ? body.links : [];
    const incomingCollections: any[] = Array.isArray(body.collections) ? body.collections : [];
    const incomingFacets: any[] = Array.isArray(body.facets) ? body.facets : [];
    const incomingLinkFacets: any[] = Array.isArray(body.linkFacets) ? body.linkFacets : [];

    if (
      incomingLinks.length === 0 &&
      incomingCollections.length === 0 &&
      incomingFacets.length === 0 &&
      incomingLinkFacets.length === 0
    ) {
      return NextResponse.json({ upserted: 0 });
    }

    // ── Facets: merge by (userId, name); keep the winning server id and
    //    record local→server id mappings so link-facets can be remapped. ──
    const facetIdMap = new Map<string, string>();
    const facetByName = new Map<string, string>();
    const facetIds = new Set<string>();
    if (incomingFacets.length > 0) {
      const existing = await db
        .select({ id: facetDefinitions.id, name: facetDefinitions.name })
        .from(facetDefinitions)
        .where(eq(facetDefinitions.userId, userId))
        .execute();
      for (const f of existing) {
        facetByName.set(f.name, f.id);
        facetIds.add(f.id);
      }
      for (const f of incomingFacets) {
        const existingId = facetByName.get(f.name);
        if (existingId) {
          facetIdMap.set(f.id, existingId);
          continue;
        }
        const id = facetIds.has(f.id) ? crypto.randomUUID() : f.id;
        await db
          .insert(facetDefinitions)
          .values({ id, userId, name: f.name, type: f.type, color: f.color ?? null })
          .onConflictDoNothing()
          .execute();
        facetIdMap.set(f.id, id);
        facetByName.set(f.name, id);
        facetIds.add(id);
      }
    }

    // ── Links: merge by (userId, url); preserve the local id when the url is
    //    new so link-facets can reference it unchanged. ──
    const linkByUrl = new Map<string, string>();
    const linkIds = new Set<string>();
    if (incomingLinks.length > 0) {
      const existing = await db
        .select({ id: links.id, url: links.url })
        .from(links)
        .where(eq(links.userId, userId))
        .execute();
      for (const l of existing) {
        linkByUrl.set(l.url, l.id);
        linkIds.add(l.id);
      }
      for (const l of incomingLinks) {
        if (linkByUrl.has(l.url)) continue;
        const id = linkIds.has(l.id) ? crypto.randomUUID() : l.id;
        await db
          .insert(links)
          .values({
            id,
            userId,
            url: l.url,
            title: l.title ?? "Untitled",
            originalTitle: l.originalTitle ?? null,
            description: l.description ?? null,
            faviconUrl: l.faviconUrl ?? null,
            capturedAt: l.capturedAt ? new Date(l.capturedAt) : new Date(),
            lastVisitedAt: l.lastVisitedAt ? new Date(l.lastVisitedAt) : null,
            lastModifiedAt: l.lastModifiedAt ? new Date(l.lastModifiedAt) : null,
            visitCount: l.visitCount ?? 0,
            source: LINK_SOURCES.has(l.source) ? l.source : "api",
            isPublic: false,
          })
          .onConflictDoNothing()
          .execute();
        linkIds.add(id);
        linkByUrl.set(l.url, id);
      }
    }

    // ── Collections: no unique constraint on name, so preserve local ids and
    //    ignore PK conflicts. ──
    for (const c of incomingCollections) {
      await db
        .insert(smartCollections)
        .values({
          id: c.id ?? crypto.randomUUID(),
          userId,
          name: c.name ?? "Untitled",
          description: c.description ?? null,
          filterRules: c.filterRules ?? {},
          displaySettings: c.displaySettings ?? {},
          omnibarTokens: Array.isArray(c.omnibarTokens) ? c.omnibarTokens : [],
          layoutPosition: c.layoutPosition ?? null,
        })
        .onConflictDoNothing()
        .execute();
    }

    // ── Link facets: remap facetDefinitionId to server ids. Links were
    //    inserted above (preserving local ids) so linkId FKs already resolve.
    //    The client only sends these after the links are uploaded. ──
    for (const lf of incomingLinkFacets) {
      const facetId = facetIdMap.get(lf.facetDefinitionId) ?? lf.facetDefinitionId;
      const exists = await db
        .select({ id: linkFacets.id })
        .from(linkFacets)
        .where(eq(linkFacets.id, lf.id))
        .execute()
        .then((rows) => rows[0]);
      if (exists) continue;
      await db
        .insert(linkFacets)
        .values({
          id: lf.id,
          linkId: lf.linkId,
          facetDefinitionId: facetId,
          userId,
          numericValue: lf.numericValue ?? null,
          textContent: lf.textContent ?? null,
        })
        .onConflictDoNothing()
        .execute();
    }

    return NextResponse.json({
      upserted: incomingLinks.length + incomingCollections.length + incomingFacets.length + incomingLinkFacets.length,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Unknown error" },
      { status: 500 }
    );
  }
}
