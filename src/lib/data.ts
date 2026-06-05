import { db } from "@/lib/db";
import { smartCollections, userSettings, facetDefinitions, links, linkFacets } from "@/db/schema";
import { eq, and, inArray, like, gte, lte, desc, asc, sql } from "drizzle-orm";
import { executeFilterRules, enrichWithFacets } from "@/lib/query-builder";
import type { FilterRules, DisplaySettings, LayoutPosition, LinkSource } from "@/types";

const TEMP_USER_ID = "dev-user";

// ─── Types ───────────────────────────────────────────────────────────────────

export type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
  layoutPosition: LayoutPosition | null;
  createdAt: Date;
  updatedAt: Date;
};

export type SettingsData = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  backgroundBlur?: number;   // new: px of blur on background image
  theme: string;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
};

export type Facet = {
  id: string;
  name: string;
  type: string;
  color: string | null;
};

export type Link = {
  id: string;
  url: string;
  title: string;
  description: string | null;
  faviconUrl: string | null;
  capturedAt: Date;
  lastVisitedAt: Date | null;
  visitCount: number;
  source: LinkSource;
  rating?: number;
  tags?: string[];
};

// ─── Collections ─────────────────────────────────────────────────────────────

export function getCollections(): SmartCollection[] {
  const rows = db
    .select()
    .from(smartCollections)
    .where(eq(smartCollections.userId, TEMP_USER_ID))
    .all();

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    filterRules: typeof r.filterRules === "string" ? JSON.parse(r.filterRules) : r.filterRules,
    displaySettings: typeof r.displaySettings === "string" ? JSON.parse(r.displaySettings) : r.displaySettings,
    layoutPosition: r.layoutPosition ? (typeof r.layoutPosition === "string" ? JSON.parse(r.layoutPosition) : r.layoutPosition) : null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export function createCollection(payload: {
  name: string;
  description?: string;
  filterRules: FilterRules;
  displaySettings?: DisplaySettings;
  layoutPosition?: LayoutPosition;
}): SmartCollection {
  const now = new Date();
  const row = db
    .insert(smartCollections)
    .values({
      userId: TEMP_USER_ID,
      name: payload.name,
      description: payload.description ?? null,
      filterRules: JSON.stringify(payload.filterRules),
      displaySettings: JSON.stringify(
        payload.displaySettings ?? {
          viewMode: "list",
          showFavicon: true,
          showTitle: true,
          showDescription: false,
          showRating: false,
          showDates: false,
          showVisitCount: false,
          showSource: false,
          faviconSize: "sm",
        }
      ),
      layoutPosition: payload.layoutPosition ? JSON.stringify(payload.layoutPosition) : null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    filterRules: typeof row.filterRules === "string" ? JSON.parse(row.filterRules) : row.filterRules,
    displaySettings: typeof row.displaySettings === "string" ? JSON.parse(row.displaySettings) : row.displaySettings,
    layoutPosition: row.layoutPosition ? (typeof row.layoutPosition === "string" ? JSON.parse(row.layoutPosition) : row.layoutPosition) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function updateCollection(
  id: string,
  payload: Partial<{
    name: string;
    description: string | null;
    filterRules: FilterRules;
    displaySettings: DisplaySettings;
    layoutPosition: LayoutPosition | null;
  }>
): SmartCollection {
  const existing = db
    .select()
    .from(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .get();

  if (!existing) throw new Error("Collection not found");

  const updated = db
    .update(smartCollections)
    .set({
      name: payload.name ?? existing.name,
      description: payload.description !== undefined ? payload.description : existing.description,
      filterRules: payload.filterRules ? JSON.stringify(payload.filterRules) : existing.filterRules,
      displaySettings: payload.displaySettings ? JSON.stringify(payload.displaySettings) : existing.displaySettings,
      layoutPosition: payload.layoutPosition !== undefined ? (payload.layoutPosition ? JSON.stringify(payload.layoutPosition) : null) : existing.layoutPosition,
      updatedAt: new Date(),
    })
    .where(eq(smartCollections.id, id))
    .returning()
    .get();

  return {
    id: updated.id,
    name: updated.name,
    description: updated.description,
    filterRules: typeof updated.filterRules === "string" ? JSON.parse(updated.filterRules) : updated.filterRules,
    displaySettings: typeof updated.displaySettings === "string" ? JSON.parse(updated.displaySettings) : updated.displaySettings,
    layoutPosition: updated.layoutPosition ? (typeof updated.layoutPosition === "string" ? JSON.parse(updated.layoutPosition) : updated.layoutPosition) : null,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export function deleteCollection(id: string): void {
  db.delete(smartCollections)
    .where(and(eq(smartCollections.id, id), eq(smartCollections.userId, TEMP_USER_ID)))
    .run();
}

export function saveLayout(updates: { id: string; layoutPosition: LayoutPosition }[]): void {
  const now = new Date();
  for (const u of updates) {
    db.update(smartCollections)
      .set({ layoutPosition: JSON.stringify(u.layoutPosition), updatedAt: now })
      .where(eq(smartCollections.id, u.id))
      .run();
  }
}

// ─── Settings ────────────────────────────────────────────────────────────────

export function getSettings(): SettingsData {
  const row = db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, TEMP_USER_ID))
    .get();

  if (!row) {
    // Create default settings
    const now = new Date();
    const inserted = db
      .insert(userSettings)
      .values({
        userId: TEMP_USER_ID,
        backgroundImage: null,
        backgroundOverlayOpacity: 40,
        gridColumns: 6,
        theme: "glass-dark",
        glassOpacity: 75,
        glassBlur: 20,
        glassShadow: 30,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    return {
      backgroundImage: inserted.backgroundImage,
      backgroundOverlayOpacity: inserted.backgroundOverlayOpacity,
      theme: inserted.theme,
      glassOpacity: inserted.glassOpacity,
      glassBlur: inserted.glassBlur,
      glassShadow: inserted.glassShadow,
    };
  }

  return {
    backgroundImage: row.backgroundImage,
    backgroundOverlayOpacity: row.backgroundOverlayOpacity,
    theme: row.theme,
    glassOpacity: row.glassOpacity,
    glassBlur: row.glassBlur,
    glassShadow: row.glassShadow,
  };
}

export function saveSettings(payload: Partial<SettingsData>): SettingsData {
  const existing = db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, TEMP_USER_ID))
    .get();

  const now = new Date();

  if (!existing) {
    const inserted = db
      .insert(userSettings)
      .values({
        userId: TEMP_USER_ID,
        backgroundImage: payload.backgroundImage ?? null,
        backgroundOverlayOpacity: payload.backgroundOverlayOpacity ?? 0,
        backgroundBlur: payload.backgroundBlur ?? 0,
        gridColumns: 6,
        theme: payload.theme ?? "glass-dark",
        glassOpacity: payload.glassOpacity ?? 75,
        glassBlur: payload.glassBlur ?? 20,
        glassShadow: payload.glassShadow ?? 30,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    return {
      backgroundImage: inserted.backgroundImage,
      backgroundOverlayOpacity: inserted.backgroundOverlayOpacity,
      backgroundBlur: inserted.backgroundBlur,
      theme: inserted.theme,
      glassOpacity: inserted.glassOpacity,
      glassBlur: inserted.glassBlur,
      glassShadow: inserted.glassShadow,
    };
  }

  const updated = db
    .update(userSettings)
    .set({
      backgroundImage: payload.backgroundImage !== undefined ? payload.backgroundImage : existing.backgroundImage,
      backgroundOverlayOpacity: payload.backgroundOverlayOpacity ?? existing.backgroundOverlayOpacity,
      backgroundBlur: payload.backgroundBlur ?? existing.backgroundBlur,
      theme: payload.theme ?? existing.theme,
      glassOpacity: payload.glassOpacity ?? existing.glassOpacity,
      glassBlur: payload.glassBlur ?? existing.glassBlur,
      glassShadow: payload.glassShadow ?? existing.glassShadow,
      updatedAt: now,
    })
    .where(eq(userSettings.userId, TEMP_USER_ID))
    .returning()
    .get();

  return {
    backgroundImage: updated.backgroundImage,
    backgroundOverlayOpacity: updated.backgroundOverlayOpacity,
    backgroundBlur: updated.backgroundBlur,
    theme: updated.theme,
    glassOpacity: updated.glassOpacity,
    glassBlur: updated.glassBlur,
    glassShadow: updated.glassShadow,
  };
}

// ─── Facets ──────────────────────────────────────────────────────────────────

export function getFacets(): Facet[] {
  const rows = db
    .select()
    .from(facetDefinitions)
    .where(eq(facetDefinitions.userId, TEMP_USER_ID))
    .all();

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    color: r.color,
  }));
}

// ─── Links (for collection cards + search) ───────────────────────────────────

export function getCollectionLinks(collectionId: string, limit = 1000, offset = 0): { links: Link[]; total: number } {
  // For MVP we return empty — collection cards will be refactored to use searchLinks with the collection's filterRules
  // This keeps the data layer simple; the UI layer decides how to present collection contents.
  return { links: [], total: 0 };
}

export function searchLinks(filters: FilterRules, limit = 50, offset = 0): { links: Link[]; total: number } {
  // Use the existing battle-tested query builder (handles tag/rating post-filtering, sorting, pagination)
  const rows = executeFilterRules(filters, limit, offset);
  const enriched = enrichWithFacets(rows) as any[];

  const linksOut: Link[] = enriched.map((r) => ({
    id: r.id,
    url: r.url,
    title: r.title,
    description: r.description,
    faviconUrl: r.faviconUrl,
    capturedAt: r.capturedAt,
    lastVisitedAt: r.lastVisitedAt,
    visitCount: r.visitCount,
    source: r.source as LinkSource,
    rating: r.rating,
    tags: r.facets?.filter((f: any) => f.type === "tag").map((f: any) => f.name),
  }));

  // For total we still need a count path — reuse countFilterRules
  // For MVP we return the current page length as a lower bound; callers that need exact total can call countFilterRules directly.
  return { links: linksOut, total: linksOut.length };
}
