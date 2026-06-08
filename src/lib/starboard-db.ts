import { createCollection, type Collection } from "@tanstack/db";

import type {
  FilterRules,
  DisplaySettings,
  LayoutPosition,
  LinkSource,
} from "@/types";

// ─── Types ───────────────────────────────────────────────────────────────────

export type LinkRecord = {
  id: string;
  url: string;
  title: string;
  originalTitle: string | null;
  description: string | null;
  faviconUrl: string | null;
  capturedAt: string;
  lastVisitedAt: string | null;
  lastModifiedAt: string | null;
  visitCount: number;
  source: string;
};

export type CollectionRecord = {
  id: string;
  name: string;
  description: string | null;
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
  layoutPosition: LayoutPosition | null;
  createdAt: string;
  updatedAt: string;
};

export type FacetRecord = {
  id: string;
  name: string;
  type: string;
  color: string | null;
};

export type LinkFacetRecord = {
  id: string;
  linkId: string;
  facetDefinitionId: string;
  numericValue: number | null;
  textContent: string | null;
};

export type SettingsRecord = {
  id: string;
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  theme: string;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
};

export type DomainFaviconRecord = {
  domain: string;
  userId: string;
  faviconSource: "default" | "custom";
  faviconData: string | null;
  lastFetchedAt: string | null;
  updatedAt: string;
};

// ─── TANSTACK DB Collections ─────────────────────────────────────────────────

export let linksCollection: Collection<LinkRecord, string>;
export let collectionsCollection: Collection<CollectionRecord, string>;
export let facetsCollection: Collection<FacetRecord, string>;
export let linkFacetsCollection: Collection<LinkFacetRecord, string>;
export let settingsCollection: Collection<SettingsRecord, string>;
export let domainFaviconsCollection: Collection<DomainFaviconRecord, string>;

const noopSync = {
  sync: () => () => {},
};

export function initCollections() {
  try {
    linksCollection = createCollection<LinkRecord, string>({
      id: "starboard-links",
      getKey: (l) => l.id,
      sync: noopSync,
      onInsert: async () => {},
      onUpdate: async () => {},
      onDelete: async () => {},
    });
  } catch (e) {
    console.error("[sb] links collection failed", e);
    throw e;
  }

  collectionsCollection = createCollection<CollectionRecord, string>({
    id: "starboard-collections",
    getKey: (c) => c.id,
    sync: noopSync,
    onInsert: async () => {},
    onUpdate: async () => {},
    onDelete: async () => {},
  });

  facetsCollection = createCollection<FacetRecord, string>({
    id: "starboard-facets",
    getKey: (f) => f.id,
    sync: noopSync,
    onInsert: async () => {},
    onUpdate: async () => {},
    onDelete: async () => {},
  });

  linkFacetsCollection = createCollection<LinkFacetRecord, string>({
    id: "starboard-link-facets",
    getKey: (lf) => lf.id,
    sync: noopSync,
    onInsert: async () => {},
    onUpdate: async () => {},
    onDelete: async () => {},
  });

  settingsCollection = createCollection<SettingsRecord, string>({
    id: "starboard-settings",
    getKey: (s) => s.id,
    sync: noopSync,
    onInsert: async () => {},
    onUpdate: async () => {},
    onDelete: async () => {},
  });

  domainFaviconsCollection = createCollection<DomainFaviconRecord, string>({
    id: "starboard-domain-favicons",
    getKey: (d) => d.domain,
    sync: noopSync,
    onInsert: async () => {},
    onUpdate: async () => {},
    onDelete: async () => {},
  });
}

function getState<T extends object>(collection: Collection<T, string>) {
  return (collection as any)._state as {
    optimisticUpserts: Map<string, T>;
    optimisticDeletes: Set<string>;
    pendingOptimisticUpserts: Map<string, T>;
    pendingOptimisticDirectUpserts: Set<string>;
    size: number;
    recomputeOptimisticState: (v: boolean) => void;
  };
}

export function hydrateLinks(items: LinkRecord[]) {
  bulkLoad(linksCollection, items);
}

export function hydrateCollections(items: CollectionRecord[]) {
  bulkLoad(collectionsCollection, items);
}

export function hydrateFacets(items: FacetRecord[]) {
  bulkLoad(facetsCollection, items);
}

export function hydrateLinkFacets(items: LinkFacetRecord[]) {
  bulkLoad(linkFacetsCollection, items);
}

export function hydrateSettings(item: SettingsRecord | null) {
  if (!item) return;
  bulkLoad(settingsCollection, [item]);
}

export function hydrateDomainFavicons(items: DomainFaviconRecord[]) {
  bulkLoad(domainFaviconsCollection, items);
}

export function bulkLoad<T extends object>(collection: Collection<T, string>, items: T[]) {
  if (items.length === 0) return;
  const state = getState<T>(collection);
  const getKey = (collection as any).config.getKey as (item: T) => string;
  for (const item of items) {
    const key = getKey(item);
    state.pendingOptimisticUpserts.set(key, item);
    state.pendingOptimisticDirectUpserts.add(key);
  }
  state.recomputeOptimisticState(true);
}

export function hydrateEssentialsFromLocalStorage(): boolean {
  try {
    let hadData = false;

    // Settings — always try to hydrate if present (this is the fast path for theme + background)
    const s = localStorage.getItem("sb-settings");
    if (s) {
      const parsed = JSON.parse(s);
      if (parsed && typeof parsed === "object") {
        // We accept the object even if it doesn't have an id yet (defensive)
        bulkLoad(settingsCollection, [parsed]);
        hadData = true;
      }
    }

    const c = localStorage.getItem("sb-collections");
    if (c) {
      const cols = JSON.parse(c);
      if (Array.isArray(cols) && cols.length > 0) { bulkLoad(collectionsCollection, cols); hadData = true; }
    }

    const f = localStorage.getItem("sb-facets");
    if (f) {
      const facets = JSON.parse(f);
      if (Array.isArray(facets) && facets.length > 0) { bulkLoad(facetsCollection, facets); hadData = true; }
    }

    return hadData;
  } catch (e) {
    console.warn("[sb-db] localStorage hydration failed", e);
    return false;
  }
}

export function persistEssentialsToLocalStorage(): void {
  try {
    // Collections + facets (existing)
    const cols = [...collectionsCollection.values()];
    localStorage.setItem("sb-collections", JSON.stringify(cols));

    const facs = [...facetsCollection.values()];
    localStorage.setItem("sb-facets", JSON.stringify(facs));

    // Settings — also persist here for the fast synchronous boot path
    const settingsRows = [...settingsCollection.values()];
    if (settingsRows.length > 0) {
      localStorage.setItem("sb-settings", JSON.stringify(settingsRows[0]));
    }
  } catch (e) {
    console.warn("[sb-db] localStorage persist failed", e);
  }
}

// ─── Query functions ─────────────────────────────────────────────────────────

const RATING_SCALE = 20;

export type EnrichedLink = LinkRecord & {
  rating: number;
  tags: string[];
};

// Pre-built indexes for O(1) lookups instead of O(N) spreads
let linkFacetsByLinkId: Map<string, LinkFacetRecord[]> | null = null;
let tagDefIds: Set<string> | null = null;

// User-set rating overrides. This is the source of truth for any rating the
// user has changed this session. enrichLink reads this FIRST so optimistic
// updates are instant and can never be clobbered by preload bulkLoad().
// Key: linkId, Value: rating 0-5 (0 means explicitly cleared).
const ratingOverrides = new Map<string, number>();

export function setRatingOverride(linkId: string, rating: number) {
  ratingOverrides.set(linkId, rating);
}

export function getRatingOverride(linkId: string): number | undefined {
  return ratingOverrides.get(linkId);
}

export function invalidateLinkFacetIndexes() {
  linkFacetsByLinkId = null;
  tagDefIds = null;
}

// Link facet change notification system.
// Components subscribe via useSyncExternalStore to re-render when ratings/tags change.
// This is a module-level signal, NOT in React context, so only subscribing components update.
let _linkFacetVersion = 0;
const _linkFacetListeners = new Set<() => void>();

export function getLinkFacetVersion(): number {
  return _linkFacetVersion;
}

export function subscribeLinkFacetChanges(callback: () => void): () => void {
  _linkFacetListeners.add(callback);
  return () => { _linkFacetListeners.delete(callback); };
}

export function notifyLinkFacetChange() {
  _linkFacetVersion++;
  _linkFacetListeners.forEach(cb => cb());
}

function ensureIndexes() {
  if (linkFacetsByLinkId) return;
  linkFacetsByLinkId = new Map();
  for (const lf of linkFacetsCollection.values()) {
    const arr = linkFacetsByLinkId.get(lf.linkId) ?? [];
    arr.push(lf);
    linkFacetsByLinkId.set(lf.linkId, arr);
  }
  tagDefIds = new Set(
    [...facetsCollection.values()]
      .filter((d) => d.type === "tag")
      .map((d) => d.id),
  );
}

function enrichLink(link: LinkRecord): EnrichedLink {
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(link.id) ?? [];
  const ratingFacet = facets.find((f) => {
    const def = facetsCollection.get(f.facetDefinitionId);
    return def?.type === "rating" && f.numericValue !== null;
  });
  const tags = facets
    .filter((lf) => tagDefIds!.has(lf.facetDefinitionId))
    .map((lf) => facetsCollection.get(lf.facetDefinitionId)?.name ?? "")
    .filter(Boolean);

  // User override wins over whatever the preload/bulkLoad put in the collection.
  const override = ratingOverrides.get(link.id);
  const rating =
    override !== undefined
      ? override
      : ratingFacet
        ? Math.round((ratingFacet.numericValue ?? 0) / RATING_SCALE)
        : 0;

  return {
    ...link,
    rating,
    tags,
  };
}

function matchTextQuery(text: string, query: string): boolean {
  return text?.toLowerCase().includes(query.toLowerCase()) ?? false;
}

function matchLink(link: LinkRecord, filters: FilterRules): boolean {
  if (filters.sources && filters.sources.length > 0) {
    if (!filters.sources.includes(link.source as LinkSource)) return false;
  }

  if (filters.excludedSources && filters.excludedSources.length > 0) {
    if (filters.excludedSources.includes(link.source as LinkSource)) return false;
  }

  if (filters.textQuery && filters.textQuery.trim()) {
    const q = filters.textQuery.trim();
    if (
      !matchTextQuery(link.title, q) &&
      !matchTextQuery(link.description ?? "", q)
    ) {
      return false;
    }
  }

  if (filters.dateFilters) {
    const df = filters.dateFilters;
    const captured = new Date(link.capturedAt).getTime();
    if (df.capturedAfter && captured < new Date(df.capturedAfter).getTime())
      return false;
    if (df.capturedBefore && captured > new Date(df.capturedBefore).getTime())
      return false;
    if (df.visitedAfter && link.lastVisitedAt) {
      const visited = new Date(link.lastVisitedAt).getTime();
      if (visited < new Date(df.visitedAfter).getTime()) return false;
    }
    if (df.lastModifiedAfter && link.lastModifiedAt) {
      const mod = new Date(link.lastModifiedAt).getTime();
      if (mod < new Date(df.lastModifiedAfter).getTime()) return false;
    }
  }

  if (filters.visitCount) {
    if (
      filters.visitCount.min !== undefined &&
      link.visitCount < filters.visitCount.min
    )
      return false;
    if (
      filters.visitCount.max !== undefined &&
      link.visitCount > filters.visitCount.max
    )
      return false;
  }

  if (filters.tags && filters.tags.length > 0) {
    const linkTags = getLinkTags(link.id);
    if (!filters.tags.some((t) => linkTags.includes(t))) return false;
  }

  if (filters.excludedTags && filters.excludedTags.length > 0) {
    const linkTags = getLinkTags(link.id);
    if (filters.excludedTags.some((t) => linkTags.includes(t))) return false;
  }

  if (filters.ratingFilters && filters.ratingFilters.length > 0) {
    for (const rf of filters.ratingFilters) {
      const linkRating = getLinkRating(link.id, rf.facetName);
      if (linkRating === null) return false;
      if (rf.min !== undefined && linkRating < rf.min) return false;
      if (rf.max !== undefined && linkRating > rf.max) return false;
    }
  }

  return true;
}

function getLinkTags(linkId: string): string[] {
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(linkId) ?? [];
  return facets
    .filter((lf) => tagDefIds!.has(lf.facetDefinitionId))
    .map((lf) => facetsCollection.get(lf.facetDefinitionId)?.name ?? "")
    .filter(Boolean);
}

function getLinkRating(linkId: string, facetName: string): number | null {
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(linkId) ?? [];
  const lf = facets.find((f) => {
    const def = facetsCollection.get(f.facetDefinitionId);
    return def?.name === facetName && def?.type === "rating";
  });
  if (!lf || lf.numericValue === null) return null;
  return Math.round(lf.numericValue / RATING_SCALE);
}

export function searchLinks(
  filters: FilterRules,
  limit: number,
  offset: number,
): { links: EnrichedLink[]; total: number } {
  const allLinks = [...linksCollection.values()];
  const matching = allLinks.filter((l) => matchLink(l, filters));

  // Build sort pipeline
  const sortPipeline: Array<{ field: string; multiplier: number }> = [];
  if (filters.multiSort && filters.multiSort.length > 0) {
    for (const s of filters.multiSort) {
      sortPipeline.push({ field: s.field, multiplier: s.direction === "asc" ? 1 : -1 });
    }
  } else {
    const sortField = filters.sort?.field ?? "date_captured";
    const sortDir = filters.sort?.direction ?? "desc";
    sortPipeline.push({ field: sortField, multiplier: sortDir === "asc" ? 1 : -1 });
  }

  matching.sort((a, b) => {
    for (const { field: sf, multiplier } of sortPipeline) {
      let cmp = 0;
      switch (sf) {
        case "title":
          cmp = (a.title ?? "").localeCompare(b.title ?? "");
          break;
        case "visit_count":
          cmp = a.visitCount - b.visitCount;
          break;
        case "last_visited": {
          const av = a.lastVisitedAt ? new Date(a.lastVisitedAt).getTime() : 0;
          const bv = b.lastVisitedAt ? new Date(b.lastVisitedAt).getTime() : 0;
          cmp = av - bv;
          break;
        }
        case "rating": {
          const ar = enrichLink(a).rating;
          const br = enrichLink(b).rating;
          cmp = ar - br;
          break;
        }
        default:
          cmp = new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime();
      }
      if (cmp !== 0) return cmp * multiplier;
    }
    return 0;
  });

  const total = matching.length;
  const slice =
    limit === -1 ? matching : matching.slice(offset, offset + limit);
  const enriched = slice.map(enrichLink);

  return { links: enriched, total };
}

export function getDomainFavicon(domain: string): DomainFaviconRecord | undefined {
  return domainFaviconsCollection.get(domain);
}

export function getCollectionLinks(
  collectionId: string,
  limit: number,
  offset: number,
): { links: EnrichedLink[]; total: number } {
  const col = collectionsCollection.get(collectionId);
  if (!col) return { links: [], total: 0 };
  return searchLinks(col.filterRules, limit, offset);
}
