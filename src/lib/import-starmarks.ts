import { db, initializeDatabase } from "@/lib/db";
import { links, facetDefinitions, linkFacets, smartCollections } from "@/db/schema";
import { eq, and } from "drizzle-orm";

interface StarmarkRow {
  id: number;
  url: string;
  title: string;
  originalTitle?: string;
  noteText?: string;
  note?: string;
  rating: number;
  dateAdded: number;
  lastVisited: number;
  lastModified: number;
  visitCount: number;
  tags?: string[];
  $types?: Record<string, string>;
  domain?: string;
  bookmarkIds?: string[];
  dateArchived?: number;
}

interface TagRow {
  id: number;
  name: string;
  folderId?: string;
}

interface StarmarkTagRow {
  id: number;
  tagId: number;
  starmarkId: number;
}

interface CollectionRow {
  id: number;
  name: string;
  rating?: { start: number; end: number };
  tags?: string[];
  query?: string;
  sortBy?: string;
  sortOrder?: string;
  archived?: boolean;
  $types?: Record<string, string>;
}

interface ImportResult {
  linksImported: number;
  linksSkipped: number;
  ratingFacetCreated: boolean;
  tagFacetsCreated: number;
  ratingFacetsCreated: number;
  collectionsImported: number;
  collectionsSkipped: number;
  errors: string[];
}

function parseStarmarksExport(raw: string): {
  starmarks: StarmarkRow[];
  tags: TagRow[];
  starmarkTags: StarmarkTagRow[];
  collections: CollectionRow[];
} {
  const parsed = JSON.parse(raw);
  const tables = parsed.data?.data ?? [];

  const starmarksTable = tables.find((t: { tableName: string }) => t.tableName === "starmarks");
  const tagsTable = tables.find((t: { tableName: string }) => t.tableName === "tags");
  const starmarkTagsTable = tables.find((t: { tableName: string }) => t.tableName === "starmarkTags");
  const collectionsTable = tables.find((t: { tableName: string }) => t.tableName === "collections");

  return {
    starmarks: starmarksTable?.rows ?? [],
    tags: tagsTable?.rows ?? [],
    starmarkTags: starmarkTagsTable?.rows ?? [],
    collections: collectionsTable?.rows ?? [],
  };
}

async function getOrCreateTagFacet(userId: string, tagName: string): Promise<string | null> {
  const trimmed = tagName.trim();
  if (!trimmed) return null;

  const existing = await db
    .select()
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.userId, userId), eq(facetDefinitions.name, trimmed)))
    .execute().then((rows) => rows[0]);

  if (existing) return existing.id;

  const created = await db
    .insert(facetDefinitions)
    .values({
      userId,
      name: trimmed,
      type: "tag",
      isPublic: false,
    })
    .returning()
    .execute().then((rows) => rows[0]);

  return created.id;
}

function allTagNamesFromStarmark(sm: StarmarkRow, starmarkTagMap: Map<number, Set<string>>): Set<string> {
  const names = new Set<string>();
  for (const t of sm.tags ?? []) {
    if (t.trim()) names.add(t.trim());
  }
  for (const t of starmarkTagMap.get(sm.id) ?? new Set<string>()) {
    names.add(t);
  }
  return names;
}

async function attachFacetsToLink(
  userId: string,
  linkId: string,
  sm: StarmarkRow,
  allTagNames: Set<string>,
  tagFacetCache: Map<string, string | null>,
  ratingFacetId: string | null,
  ratingMap: Record<number, number>
): Promise<void> {
  // Rating facet
  if (sm.rating > 0 && ratingFacetId) {
    // Check if already attached
    const existing = await db
      .select()
      .from(linkFacets)
      .where(and(eq(linkFacets.linkId, linkId), eq(linkFacets.facetDefinitionId, ratingFacetId)))
      .execute().then((rows) => rows[0]);
    if (!existing) {
      const numericValue = ratingMap[sm.rating] ?? 0;
      await db.insert(linkFacets).values({
        linkId, facetDefinitionId: ratingFacetId, userId, numericValue,
      }).execute();
    }
  }

  // Tag facets
  for (const tagName of allTagNames) {
    let facetId = tagFacetCache.get(tagName);
    if (facetId === undefined) {
      facetId = await getOrCreateTagFacet(userId, tagName);
      tagFacetCache.set(tagName, facetId);
    }
    if (facetId) {
      // Check if already attached
      const existing = await db
        .select()
        .from(linkFacets)
        .where(and(eq(linkFacets.linkId, linkId), eq(linkFacets.facetDefinitionId, facetId)))
        .execute().then((rows) => rows[0]);
      if (!existing) {
        await db.insert(linkFacets).values({
          linkId, facetDefinitionId: facetId, userId,
        }).execute();
      }
    }
  }
}

export async function importStarmarks(fileContent: string, userId: string): Promise<ImportResult> {
  // Ensure the schema exists before querying/inserting. This is idempotent
  // (CREATE TABLE IF NOT EXISTS) so it's safe whether or not instrumentation
  // already initialized it.
  await initializeDatabase();

  const result: ImportResult = {
    linksImported: 0,
    linksSkipped: 0,
    ratingFacetCreated: false,
    tagFacetsCreated: 0,
    ratingFacetsCreated: 0,
    collectionsImported: 0,
    collectionsSkipped: 0,
    errors: [],
  };

  let parsed: ReturnType<typeof parseStarmarksExport>;
  try {
    parsed = parseStarmarksExport(fileContent);
  } catch (e) {
    result.errors.push(`Failed to parse JSON: ${e instanceof Error ? e.message : String(e)}`);
    return result;
  }

  const { starmarks, tags, starmarkTags, collections } = parsed;

  if (starmarks.length === 0) {
    result.errors.push("No starmarks found in export");
    return result;
  }

  // ── Build tag lookup from starmarkTags junction table ──
  // tagId -> tagName (split comma-separated names)
  const tagIdToNames = new Map<number, string[]>();
  for (const tag of tags) {
    const names = tag.name.split(",").map((n) => n.trim()).filter(Boolean);
    tagIdToNames.set(tag.id, names);
  }

  // starmarkId -> Set of tag names (from junction table)
  const starmarkTagMap = new Map<number, Set<string>>();
  for (const st of starmarkTags) {
    const tagNames = tagIdToNames.get(st.tagId) ?? [];
    for (const name of tagNames) {
      if (!starmarkTagMap.has(st.starmarkId)) {
        starmarkTagMap.set(st.starmarkId, new Set());
      }
      starmarkTagMap.get(st.starmarkId)!.add(name);
    }
  }

  // ── Ensure rating facet definition exists ──

  let ratingFacetId: string | null = null;
  const existingRatingFacet = await db
    .select()
    .from(facetDefinitions)
    .where(and(eq(facetDefinitions.userId, userId), eq(facetDefinitions.name, "Starmarks Rating")))
    .execute().then((rows) => rows[0]);

  if (existingRatingFacet) {
    ratingFacetId = existingRatingFacet.id;
  } else {
    const created = await db
      .insert(facetDefinitions)
      .values({
        userId,
        name: "Starmarks Rating",
        type: "rating",
        color: "#FBBF24",
        icon: "⭐",
        description: "Rating imported from Starmarks (1-5 scale)",
        isPublic: false,
      })
      .returning()
      .execute().then((rows) => rows[0]);
    ratingFacetId = created.id;
    result.ratingFacetCreated = true;
  }

  // ── Import starmarks as links ──

  const ratingMap: Record<number, number> = { 1: 20, 2: 40, 3: 60, 4: 80, 5: 100 };
  const tagFacetCache = new Map<string, string | null>();

  for (const sm of starmarks) {
    if (sm.url.startsWith("chrome-extension://")) {
      result.linksSkipped++;
      continue;
    }

    const existing = await db
      .select()
      .from(links)
      .where(and(eq(links.userId, userId), eq(links.url, sm.url)))
      .execute().then((rows) => rows[0]);

    if (existing) {
      result.linksSkipped++;
      // Still ensure tags and ratings exist for this link
      await attachFacetsToLink(userId, existing.id, sm, allTagNamesFromStarmark(sm, starmarkTagMap), tagFacetCache, ratingFacetId, ratingMap);
      continue;
    }

    const title = sm.originalTitle && sm.originalTitle.trim() ? sm.originalTitle : sm.title || "Untitled";
    const description = sm.noteText && sm.noteText.trim() ? sm.noteText : null;

    const capturedAt = sm.dateAdded > 0 ? new Date(sm.dateAdded) : undefined;
    const lastVisitedAt = sm.lastVisited > 0 ? new Date(sm.lastVisited) : undefined;
    const lastModifiedAt = sm.lastModified > 0 ? new Date(sm.lastModified) : undefined;

    // Combine tags from inline array and junction table
    const allTagNames = allTagNamesFromStarmark(sm, starmarkTagMap);

    try {
      const link = await db
        .insert(links)
        .values({
          userId,
          url: sm.url,
          title,
          description,
          source: "import_starmarks",
          capturedAt: capturedAt ?? new Date(),
          lastVisitedAt: lastVisitedAt ?? null,
          lastModifiedAt: lastModifiedAt ?? null,
          visitCount: sm.visitCount ?? 0,
          isPublic: false,
        })
        .returning()
        .execute().then((rows) => rows[0]);

      result.linksImported++;
      await attachFacetsToLink(userId, link.id, sm, allTagNames, tagFacetCache, ratingFacetId, ratingMap);
    } catch (e) {
      result.errors.push(`Failed to import starmark ${sm.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // ── Import collections as smart collections ──

  const existingCollections = await db
    .select({ name: smartCollections.name })
    .from(smartCollections)
    .where(eq(smartCollections.userId, userId))
    .execute();
  const existingCollectionNames = new Set(existingCollections.map((c) => c.name));

  for (const col of collections) {
    if (col.archived) {
      result.collectionsSkipped++;
      continue;
    }

    if (existingCollectionNames.has(col.name || "Imported Collection")) {
      result.collectionsSkipped++;
      continue;
    }

    try {
      const filterRules: Record<string, unknown> = {};

      if (col.query && col.query.trim()) {
        filterRules.textQuery = col.query.trim();
      }

      if (col.tags && col.tags.length > 0) {
        // Convert tag IDs to names (split comma-separated)
        const tagNames = new Set<string>();
        for (const tagId of col.tags) {
          const names = tagIdToNames.get(tagId as unknown as number);
          if (names) {
            for (const n of names) tagNames.add(n);
          } else if (typeof tagId === "string") {
            tagNames.add(tagId);
          }
        }
        if (tagNames.size > 0) {
          filterRules.tags = [...tagNames];
        }
      }

      if (col.rating) {
        filterRules.ratingFilters = [
          {
            facetName: "Starmarks Rating",
            min: col.rating.start > 0 ? ratingMap[col.rating.start] : undefined,
            max: col.rating.end > 0 ? ratingMap[col.rating.end] : undefined,
          },
        ];
      }

      const sortField = col.sortBy === "visitCount" ? "visit_count" : col.sortBy === "lastVisited" ? "last_visited" : "date_captured";

      if (col.sortBy) {
        filterRules.sort = {
          field: sortField,
          direction: (col.sortOrder === "asc" ? "asc" : "desc") as "asc" | "desc",
        };
      }

      if (Object.keys(filterRules).length === 0) {
        filterRules.textQuery = "";
      }

      await db.insert(smartCollections).values({
        userId,
        name: col.name || "Imported Collection",
        description: `Imported from Starmarks (id: ${col.id})`,
        filterRules,
        displaySettings: {
          viewMode: "icons",
          showFavicon: true,
          showTitle: true,
          showDescription: false,
          showRating: true,
          showDates: false,
          showVisitCount: false,
          showSource: false,
        },
      }).execute();

      existingCollectionNames.add(col.name || "Imported Collection");
      result.collectionsImported++;
    } catch (e) {
      result.errors.push(`Failed to import collection "${col.name}": ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return result;
}