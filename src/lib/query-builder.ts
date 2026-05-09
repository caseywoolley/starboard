import { db } from "@/lib/db";
import { links, linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, gte, lte, desc, asc, like, sql, inArray } from "drizzle-orm";
import type { FilterRules, LinkSource, Link } from "@/types";

const TEMP_USER_ID = "dev-user";

function getTagLinkIds(ruleTags: string[]): Set<string> {
  const tagDefs = db
    .select()
    .from(facetDefinitions)
    .where(
      and(
        eq(facetDefinitions.type, "tag"),
        inArray(facetDefinitions.name, ruleTags)
      )
    )
    .all();

  if (tagDefs.length === 0) return new Set(["__no_match__"]);

  const tagDefIds = tagDefs.map((d) => d.id);
  const taggedLinkIds = db
    .select({ linkId: linkFacets.linkId })
    .from(linkFacets)
    .where(inArray(linkFacets.facetDefinitionId, tagDefIds))
    .all();

  return new Set(taggedLinkIds.map((r) => r.linkId));
}

export function countFilterRules(rules: FilterRules): number {
  const conditions: ReturnType<typeof sql>[] = [eq(links.userId, TEMP_USER_ID)];

  if (rules.sources && rules.sources.length > 0) {
    conditions.push(inArray(links.source, rules.sources));
  }

  if (rules.dateFilters) {
    const df = rules.dateFilters;
    if (df.capturedAfter) conditions.push(gte(links.capturedAt, new Date(df.capturedAfter)));
    if (df.capturedBefore) conditions.push(lte(links.capturedAt, new Date(df.capturedBefore)));
    if (df.visitedAfter) conditions.push(gte(links.lastVisitedAt, new Date(df.visitedAfter)));
    if (df.lastModifiedAfter) conditions.push(gte(links.lastModifiedAt, new Date(df.lastModifiedAfter)));
  }

  if (rules.visitCount) {
    if (rules.visitCount.min !== undefined && rules.visitCount.min !== null) {
      conditions.push(gte(links.visitCount, rules.visitCount.min));
    }
    if (rules.visitCount.max !== undefined && rules.visitCount.max !== null) {
      conditions.push(lte(links.visitCount, rules.visitCount.max));
    }
  }

  if (rules.textQuery && rules.textQuery.trim()) {
    conditions.push(like(links.title, `%${rules.textQuery}%`));
  }

  // Tag filter — post-filter approach
  let taggedLinkIds: Set<string> | null = null;
  if (rules.tags && rules.tags.length > 0) {
    taggedLinkIds = getTagLinkIds(rules.tags);
    if (taggedLinkIds.has("__no_match__")) return 0;
  }

  // Rating filter — post-filter approach
  let ratedLinkIds: Set<string> | null = null;
  if (rules.ratingFilters && rules.ratingFilters.length > 0) {
    ratedLinkIds = new Set();
    let first = true;
    for (const rf of rules.ratingFilters) {
      const ratingDef = db
        .select()
        .from(facetDefinitions)
        .where(eq(facetDefinitions.name, rf.facetName))
        .get();
      if (!ratingDef) continue;

      const ratedAttachments = db
        .select()
        .from(linkFacets)
        .where(eq(linkFacets.facetDefinitionId, ratingDef.id))
        .all();

      const ids = new Set(
        ratedAttachments
          .filter((a) => {
            if (a.numericValue === null) return false;
            if (rf.min !== undefined && a.numericValue < rf.min) return false;
            if (rf.max !== undefined && a.numericValue > rf.max) return false;
            return true;
          })
          .map((a) => a.linkId)
      );

      if (first) {
        ratedLinkIds = ids;
        first = false;
      } else {
        ratedLinkIds = new Set([...ratedLinkIds].filter((id) => ids.has(id)));
      }
    }
  }

  // Get base results
  const baseLinks = db
    .select({ id: links.id })
    .from(links)
    .where(and(...conditions))
    .all();

  let count = baseLinks.length;

  // Apply tag post-filter
  if (taggedLinkIds) {
    count = baseLinks.filter((l) => taggedLinkIds!.has(l.id)).length;
  }

  // Apply rating post-filter
  if (ratedLinkIds) {
    // Re-filter with both tag and rating
    const idsToCheck = taggedLinkIds ? baseLinks.filter((l) => taggedLinkIds.has(l.id)) : baseLinks;
    count = idsToCheck.filter((l) => ratedLinkIds!.has(l.id)).length;
  }

  return count;
}

export function executeFilterRules(rules: FilterRules, limit = 1000, offset = 0) {
  const conditions: ReturnType<typeof sql>[] = [eq(links.userId, TEMP_USER_ID)];

  if (rules.sources && rules.sources.length > 0) {
    conditions.push(inArray(links.source, rules.sources));
  }

  if (rules.dateFilters) {
    const df = rules.dateFilters;
    if (df.capturedAfter) conditions.push(gte(links.capturedAt, new Date(df.capturedAfter)));
    if (df.capturedBefore) conditions.push(lte(links.capturedAt, new Date(df.capturedBefore)));
    if (df.visitedAfter) conditions.push(gte(links.lastVisitedAt, new Date(df.visitedAfter)));
    if (df.lastModifiedAfter) conditions.push(gte(links.lastModifiedAt, new Date(df.lastModifiedAfter)));
  }

  if (rules.visitCount) {
    if (rules.visitCount.min !== undefined && rules.visitCount.min !== null) {
      conditions.push(gte(links.visitCount, rules.visitCount.min));
    }
    if (rules.visitCount.max !== undefined && rules.visitCount.max !== null) {
      conditions.push(lte(links.visitCount, rules.visitCount.max));
    }
  }

  if (rules.textQuery && rules.textQuery.trim()) {
    conditions.push(like(links.title, `%${rules.textQuery}%`));
  }

  const sortDir = rules.sort?.direction === "asc" ? asc : desc;
  const primarySort = (() => {
    switch (rules.sort?.field) {
      case "last_visited": return sortDir(links.lastVisitedAt);
      case "visit_count": return sortDir(links.visitCount);
      case "title": return sortDir(links.title);
      default: return sortDir(links.capturedAt);
    }
  })();

  // Resolve tag filter IDs
  let taggedLinkIds: Set<string> | null = null;
  if (rules.tags && rules.tags.length > 0) {
    taggedLinkIds = getTagLinkIds(rules.tags);
    if (taggedLinkIds.has("__no_match__")) return [];
  }

  // Resolve rating filter IDs
  let ratedLinkIds: Set<string> | null = null;
  if (rules.ratingFilters && rules.ratingFilters.length > 0) {
    ratedLinkIds = new Set();
    let first = true;
    for (const rf of rules.ratingFilters) {
      const ratingDef = db
        .select()
        .from(facetDefinitions)
        .where(eq(facetDefinitions.name, rf.facetName))
        .get();
      if (!ratingDef) continue;

      const ratedAttachments = db
        .select()
        .from(linkFacets)
        .where(eq(linkFacets.facetDefinitionId, ratingDef.id))
        .all();

      const ids = new Set(
        ratedAttachments
          .filter((a) => {
            if (a.numericValue === null) return false;
            if (rf.min !== undefined && a.numericValue < rf.min) return false;
            if (rf.max !== undefined && a.numericValue > rf.max) return false;
            return true;
          })
          .map((a) => a.linkId)
      );

      if (first) {
        ratedLinkIds = ids;
        first = false;
      } else {
        ratedLinkIds = new Set([...ratedLinkIds].filter((id) => ids.has(id)));
      }
    }
  }

  const hasPostFilters = taggedLinkIds !== null || ratedLinkIds !== null;

  if (hasPostFilters) {
    // Fetch ALL base results, filter in memory, then paginate
    const allBase = db
      .select()
      .from(links)
      .where(and(...conditions))
      .orderBy(primarySort, desc(links.id))
      .all();

    let filtered = allBase;
    if (taggedLinkIds) {
      filtered = filtered.filter((link) => taggedLinkIds.has(link.id));
    }
    if (ratedLinkIds) {
      filtered = filtered.filter((link) => ratedLinkIds.has(link.id));
    }

    return filtered.slice(offset, offset + limit);
  }

  // No post-filters — use SQL pagination directly
  return db
    .select()
    .from(links)
    .where(and(...conditions))
    .orderBy(primarySort, desc(links.id))
    .limit(limit)
    .offset(offset)
    .all();
}

const RATING_SCALE = 20;

type EnrichedLink = Link & { rating: number; facets: { name: string; type: string; numericValue: number | null; textContent: string | null; color: string | null; icon: string | null }[] };

export function enrichWithFacets(linkRows: Link[]): EnrichedLink[] {
  if (linkRows.length === 0) return [];

  const linkIds = linkRows.map((l) => l.id);
  const facets = db
    .select()
    .from(linkFacets)
    .where(inArray(linkFacets.linkId, linkIds))
    .all();

  const facetDefMap = new Map<string, { name: string; type: string; color: string | null; icon: string | null }>();
  const defs = db.select().from(facetDefinitions).all();
  for (const def of defs) {
    facetDefMap.set(def.id, { name: def.name, type: def.type, color: def.color, icon: def.icon });
  }

  const linkFacetMap = new Map<string, { name: string; type: string; numericValue: number | null; textContent: string | null; color: string | null; icon: string | null }[]>();
  for (const facet of facets) {
    const def = facetDefMap.get(facet.facetDefinitionId);
    if (!def) continue;
    if (!linkFacetMap.has(facet.linkId)) linkFacetMap.set(facet.linkId, []);
    linkFacetMap.get(facet.linkId)!.push({
      name: def.name, type: def.type, numericValue: facet.numericValue,
      textContent: facet.textContent, color: def.color, icon: def.icon,
    });
  }

  return linkRows.map((link) => {
    const lf = linkFacetMap.get(link.id) ?? [];
    const ratingFacet = lf.find((f) => f.type === "rating" && f.numericValue !== null);
    return {
      ...link,
      rating: ratingFacet ? Math.round((ratingFacet.numericValue ?? 0) / RATING_SCALE) : 0,
      facets: lf,
    };
  });
}
