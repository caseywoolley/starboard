import { db as sharedDb, initializeDatabase, type StarboardDb } from "@/lib/db";
import { links, facetDefinitions, linkFacets, smartCollections } from "@/db/schema";
import { eq } from "drizzle-orm";

const RATING_FACET_NAME = "Starmarks Rating";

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

export interface ImportResult {
  linksImported: number;
  linksSkipped: number;
  ratingFacetCreated: boolean;
  tagFacetsCreated: number;
  /** Rating rows attached to links. */
  ratingFacetsCreated: number;
  /** Tag rows attached to links. */
  tagsAttached: number;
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

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Rows per bulk INSERT. Postgres caps a statement at 65,535 bind parameters;
// links bind ~10 per row and link facets 4, so both stay far below it.
const LINK_CHUNK = 500;
const FACET_CHUNK = 2000;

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

/**
 * Import a Starmarks export.
 *
 * Set-based so a large export (thousands of starmarks, ~10k tag links) is a
 * few dozen round trips instead of one per row: existing links and facets are
 * read once, then links, tag definitions and link facets are bulk-inserted in
 * chunks with ON CONFLICT DO NOTHING. Re-running is idempotent — it fills in
 * whatever a partial run missed without creating duplicates.
 *
 * `database` is injectable for tests; production uses the shared Postgres pool.
 */
export async function importStarmarks(fileContent: string, userId: string, database?: StarboardDb): Promise<ImportResult> {
  const result: ImportResult = {
    linksImported: 0,
    linksSkipped: 0,
    ratingFacetCreated: false,
    tagFacetsCreated: 0,
    ratingFacetsCreated: 0,
    tagsAttached: 0,
    collectionsImported: 0,
    collectionsSkipped: 0,
    errors: [],
  };

  // Idempotent schema bootstrap (CREATE ... IF NOT EXISTS) for the shared pool.
  if (!database) await initializeDatabase();
  const db = database ?? sharedDb;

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

  const ratingMap: Record<number, number> = { 1: 20, 2: 40, 3: 60, 4: 80, 5: 100 };

  // ── Facet definitions: rating + every tag name, created in one statement ──

  const importable = starmarks.filter((sm) => {
    if (typeof sm.url !== "string" || !sm.url || sm.url.startsWith("chrome-extension://")) {
      result.linksSkipped++;
      return false;
    }
    return true;
  });
  const tagNamesByStarmark = new Map<StarmarkRow, Set<string>>();
  const allTagNames = new Set<string>();
  for (const sm of importable) {
    const names = allTagNamesFromStarmark(sm, starmarkTagMap);
    tagNamesByStarmark.set(sm, names);
    for (const n of names) allTagNames.add(n);
  }

  const loadFacetDefs = () =>
    db.select({ id: facetDefinitions.id, name: facetDefinitions.name, type: facetDefinitions.type })
      .from(facetDefinitions)
      .where(eq(facetDefinitions.userId, userId))
      .execute();
  let defs = await loadFacetDefs();
  const defByName = () => new Map(defs.map((d) => [d.name, d]));
  let byName = defByName();

  const missingDefs: (typeof facetDefinitions.$inferInsert)[] = [];
  if (!byName.has(RATING_FACET_NAME)) {
    missingDefs.push({
      userId, name: RATING_FACET_NAME, type: "rating", color: "#FBBF24", icon: "⭐",
      description: "Rating imported from Starmarks (1-5 scale)", isPublic: false,
    });
    result.ratingFacetCreated = true;
  }
  for (const name of allTagNames) {
    if (!byName.has(name)) missingDefs.push({ userId, name, type: "tag", isPublic: false });
  }
  if (missingDefs.length > 0) {
    for (const part of chunks(missingDefs, LINK_CHUNK)) {
      const created = await db.insert(facetDefinitions).values(part)
        .onConflictDoNothing()
        .returning({ id: facetDefinitions.id, type: facetDefinitions.type })
        .execute();
      result.tagFacetsCreated += created.filter((d) => d.type === "tag").length;
    }
    defs = await loadFacetDefs();
    byName = defByName();
  }
  const ratingFacetId = byName.get(RATING_FACET_NAME)?.id ?? null;
  const tagFacetId = (name: string) => {
    const d = byName.get(name);
    return d && d.type === "tag" ? d.id : null;
  };

  // ── Links: skip URLs the user already has, bulk-insert the rest ──

  const linkIdByUrl = new Map<string, string>();
  const existingLinks = await db.select({ id: links.id, url: links.url })
    .from(links).where(eq(links.userId, userId)).execute();
  for (const l of existingLinks) linkIdByUrl.set(l.url, l.id);

  const seen = new Set<string>();
  const newRows: (typeof links.$inferInsert)[] = [];
  for (const sm of importable) {
    if (linkIdByUrl.has(sm.url) || seen.has(sm.url)) {
      result.linksSkipped++;
      continue;
    }
    seen.add(sm.url);
    newRows.push({
      userId,
      url: sm.url,
      title: sm.originalTitle && sm.originalTitle.trim() ? sm.originalTitle : sm.title || "Untitled",
      description: sm.noteText && sm.noteText.trim() ? sm.noteText : null,
      source: "import_starmarks",
      capturedAt: sm.dateAdded > 0 ? new Date(sm.dateAdded) : new Date(),
      lastVisitedAt: sm.lastVisited > 0 ? new Date(sm.lastVisited) : null,
      lastModifiedAt: sm.lastModified > 0 ? new Date(sm.lastModified) : null,
      visitCount: sm.visitCount ?? 0,
      isPublic: false,
    });
  }
  for (const part of chunks(newRows, LINK_CHUNK)) {
    try {
      const inserted = await db.insert(links).values(part)
        .onConflictDoNothing({ target: [links.userId, links.url] })
        .returning({ id: links.id, url: links.url })
        .execute();
      for (const l of inserted) linkIdByUrl.set(l.url, l.id);
      result.linksImported += inserted.length;
      result.linksSkipped += part.length - inserted.length;
    } catch (e) {
      result.errors.push(`Failed to import ${part.length} links: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // A concurrent import may have inserted some of these URLs first; pick up their ids.
  if (newRows.some((r) => !linkIdByUrl.has(r.url))) {
    const again = await db.select({ id: links.id, url: links.url })
      .from(links).where(eq(links.userId, userId)).execute();
    for (const l of again) linkIdByUrl.set(l.url, l.id);
  }

  // ── Ratings + tags: one row per (link, facet), never duplicated ──

  const attached = new Set<string>();
  const existingFacets = await db.select({ linkId: linkFacets.linkId, facetDefinitionId: linkFacets.facetDefinitionId })
    .from(linkFacets).where(eq(linkFacets.userId, userId)).execute();
  for (const f of existingFacets) attached.add(`${f.linkId}|${f.facetDefinitionId}`);

  const facetRows: (typeof linkFacets.$inferInsert)[] = [];
  const attach = (linkId: string, facetDefinitionId: string, numericValue?: number) => {
    const key = `${linkId}|${facetDefinitionId}`;
    if (attached.has(key)) return;
    attached.add(key);
    facetRows.push(numericValue === undefined
      ? { linkId, facetDefinitionId, userId }
      : { linkId, facetDefinitionId, userId, numericValue });
  };
  for (const sm of importable) {
    const linkId = linkIdByUrl.get(sm.url);
    if (!linkId) continue;
    if (sm.rating > 0 && ratingFacetId) attach(linkId, ratingFacetId, ratingMap[sm.rating] ?? 0);
    for (const name of tagNamesByStarmark.get(sm) ?? []) {
      const id = tagFacetId(name);
      if (id) attach(linkId, id);
    }
  }
  for (const part of chunks(facetRows, FACET_CHUNK)) {
    try {
      const inserted = await db.insert(linkFacets).values(part)
        .onConflictDoNothing()
        .returning({ facetDefinitionId: linkFacets.facetDefinitionId })
        .execute();
      for (const f of inserted) {
        if (f.facetDefinitionId === ratingFacetId) result.ratingFacetsCreated++;
        else result.tagsAttached++;
      }
    } catch (e) {
      result.errors.push(`Failed to attach ${part.length} tags/ratings: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // ── Import collections as smart collections ──

  const existingCollections = await db
    .select({ name: smartCollections.name })
    .from(smartCollections)
    .where(eq(smartCollections.userId, userId))
    .execute();
  const existingCollectionNames = new Set(existingCollections.map((c) => c.name));

  const collectionRows: (typeof smartCollections.$inferInsert)[] = [];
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
            facetName: RATING_FACET_NAME,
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

      collectionRows.push({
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
      });

      existingCollectionNames.add(col.name || "Imported Collection");
    } catch (e) {
      result.errors.push(`Failed to import collection "${col.name}": ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (collectionRows.length > 0) {
    try {
      await db.insert(smartCollections).values(collectionRows).execute();
      result.collectionsImported = collectionRows.length;
    } catch (e) {
      result.errors.push(`Failed to import collections: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return result;
}