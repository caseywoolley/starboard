import { db } from "@/lib/db";
import { links, linkFacets, facetDefinitions } from "@/db/schema";
import { eq, and, gte, lte, desc, asc, like, sql, inArray } from "drizzle-orm";
import type { FilterRules, LinkSource } from "@/types";

const TEMP_USER_ID = "dev-user";

export function executeFilterRules(rules: FilterRules, limit = 50) {
  const conditions = [eq(links.userId, TEMP_USER_ID)];

  // Source filter
  if (rules.sources && rules.sources.length > 0) {
    conditions.push(inArray(links.source, rules.sources));
  }

  // Date filters
  if (rules.dateFilters) {
    const df = rules.dateFilters;
    if (df.capturedAfter) {
      conditions.push(gte(links.capturedAt, new Date(df.capturedAfter)));
    }
    if (df.capturedBefore) {
      conditions.push(lte(links.capturedAt, new Date(df.capturedBefore)));
    }
    if (df.visitedAfter) {
      conditions.push(gte(links.lastVisitedAt, new Date(df.visitedAfter)));
    }
    if (df.lastModifiedAfter) {
      conditions.push(gte(links.lastModifiedAt, new Date(df.lastModifiedAfter)));
    }
  }

  // Visit count filter
  if (rules.visitCount) {
    if (rules.visitCount.min !== undefined && rules.visitCount.min !== null) {
      conditions.push(gte(links.visitCount, rules.visitCount.min));
    }
    if (rules.visitCount.max !== undefined && rules.visitCount.max !== null) {
      conditions.push(lte(links.visitCount, rules.visitCount.max));
    }
  }

  // Text search — use LIKE for simple queries (FTS for complex ones)
  if (rules.textQuery && rules.textQuery.trim()) {
    conditions.push(like(links.title, `%${rules.textQuery}%`));
  }

  // Determine sort
  let orderBy;
  const sortDir = rules.sort?.direction === "asc" ? asc : desc;
  switch (rules.sort?.field) {
    case "last_visited":
      orderBy = sortDir(links.lastVisitedAt);
      break;
    case "visit_count":
      orderBy = sortDir(links.visitCount);
      break;
    case "title":
      orderBy = sortDir(links.title);
      break;
    default:
      orderBy = sortDir(links.capturedAt);
  }

  let results = db
    .select()
    .from(links)
    .where(and(...conditions))
    .orderBy(orderBy)
    .limit(limit)
    .all();

  // Tag filter — post-filter by tag facets attached to links
  if (rules.tags && rules.tags.length > 0) {
    const tagDefs = db
      .select()
      .from(facetDefinitions)
      .where(
        and(
          eq(facetDefinitions.type, "tag"),
          inArray(facetDefinitions.name, rules.tags)
        )
      )
      .all();

    if (tagDefs.length > 0) {
      const tagDefIds = tagDefs.map((d) => d.id);
      const taggedLinkIds = new Set(
        db
          .select({ linkId: linkFacets.linkId })
          .from(linkFacets)
          .where(inArray(linkFacets.facetDefinitionId, tagDefIds))
          .all()
          .map((r) => r.linkId)
      );
      results = results.filter((link) => taggedLinkIds.has(link.id));
    } else {
      results = [];
    }
  }

  // Rating filter — post-filter by rating facet values
  if (rules.ratingFilters && rules.ratingFilters.length > 0) {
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

      const qualifyingLinkIds = new Set(
        ratedAttachments
          .filter((a) => {
            if (a.numericValue === null) return false;
            if (rf.min !== undefined && a.numericValue < rf.min) return false;
            if (rf.max !== undefined && a.numericValue > rf.max) return false;
            return true;
          })
          .map((a) => a.linkId)
      );

      results = results.filter((link) => qualifyingLinkIds.has(link.id));
    }
  }

  return results;
}
