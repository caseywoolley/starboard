import { createCollection, type Collection } from "@tanstack/db";

import type {
  FilterRules,
  DisplaySettings,
  LayoutPosition,
  LinkSource,
} from "@/types";
import type { OmnibarToken } from "@/types/omnibar";
import type { Dashboard } from "@/lib/dashboards";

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
  omnibarTokens: OmnibarToken[];
  layoutPosition: LayoutPosition | null;
  /** Dashboard page; null/unknown → first page. */
  dashboardId?: string | null;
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
  backgroundBlur: number;
  backgroundTintColor?: string | null;
  backgroundTintStrength?: number;
  theme: string;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
  density?: number;
  dashboards?: Dashboard[] | null;
  /** Present on server rows; local synthetic rows may omit it. */
  updatedAt?: string;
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
    pendingOptimisticDeletes: Set<string>;
    pendingOptimisticDirectUpserts: Set<string>;
    pendingOptimisticDirectDeletes: Set<string>;
    size: number;
    recomputeOptimisticState: (v: boolean) => void;
  };
}

// ─── Deleted-collection tombstones ─────────────────────────────────────────
// Deleting a collection removes it from memory and localStorage, but the
// IndexedDB preload snapshot, a stale server payload or a delta merge can all
// still carry the row. Every delete therefore leaves a tombstone behind and
// every collection hydration drops tombstoned ids, so no snapshot can bring a
// deleted collection back. The tombstones are tiny, so they live in
// localStorage and survive a reload.
const COLLECTION_TOMBSTONES_KEY = "sb-collection-tombstones";
let collectionTombstones = new Set<string>();

export function loadCollectionTombstones(): void {
  try {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(COLLECTION_TOMBSTONES_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      collectionTombstones = new Set(parsed.filter((id): id is string => typeof id === "string"));
    }
  } catch (e) {
    console.warn("[sb-db] tombstone load failed", e);
  }
}

export function tombstoneCollection(id: string): void {
  if (!id) return;
  collectionTombstones.add(id);
  persistCollectionTombstones();
}

export function untombstoneCollection(id: string): void {
  if (!collectionTombstones.delete(id)) return;
  persistCollectionTombstones();
}

export function isCollectionTombstoned(id: string): boolean {
  return collectionTombstones.has(id);
}

export function clearCollectionTombstones(): void {
  collectionTombstones.clear();
  persistCollectionTombstones();
}

function persistCollectionTombstones(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(COLLECTION_TOMBSTONES_KEY, JSON.stringify([...collectionTombstones]));
  } catch (e) {
    console.warn("[sb-db] tombstone persist failed", e);
  }
}

export function hydrateLinks(items: LinkRecord[]) {
  bulkLoad(linksCollection, items);
}

export function hydrateCollections(items: CollectionRecord[]) {
  // Tombstoned (deleted) collections are dropped from every snapshot: the
  // incoming set is authoritative for everything else, and bulkLoad evicts
  // whatever is missing from it — so a deleted collection stays deleted even
  // when a stale cache or an out-of-date server payload still lists it.
  bulkLoad(
    collectionsCollection,
    items.filter((c) => !collectionTombstones.has(c.id)),
  );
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

/** Merge a partial set of records without evicting anything (unlike bulkLoad,
 *  which treats its input as a full authoritative snapshot). */
export function upsertMany<T extends object>(collection: Collection<T, string>, items: T[]) {
  if (items.length === 0) return;
  const state = getState<T>(collection);
  const getKey = (collection as any).config.getKey as (item: T) => string;
  for (const item of items) {
    const key = getKey(item);
    state.pendingOptimisticUpserts.set(key, item);
    state.pendingOptimisticDirectUpserts.add(key);
    state.pendingOptimisticDeletes.delete(key);
    state.pendingOptimisticDirectDeletes.delete(key);
  }
  state.recomputeOptimisticState(true);
}

export function bulkLoad<T extends object>(collection: Collection<T, string>, items: T[]) {
  const state = getState<T>(collection);
  const getKey = (collection as any).config.getKey as (item: T) => string;

  // Reconciliation: fresh preload/cache payloads are authoritative full
  // snapshots. Evict any record that exists locally but is absent from the
  // incoming set, so deleted resources (e.g. a deleted collection) stay gone
  // across reloads instead of being resurrected by a stale upsert.
  const incoming = new Set<string>(items.map(getKey));
  const stale: string[] = [];
  for (const key of collection.keys() as IterableIterator<string>) {
    if (!incoming.has(key)) stale.push(key);
  }

  for (const item of items) {
    const key = getKey(item);
    state.pendingOptimisticUpserts.set(key, item);
    state.pendingOptimisticDirectUpserts.add(key);
    // A key evicted by an earlier (staler) snapshot must come back.
    state.pendingOptimisticDeletes.delete(key);
    state.pendingOptimisticDirectDeletes.delete(key);
  }
  for (const key of stale) {
    // Mirror the canonical delete-mutation bookkeeping (mutations.ts `case 'delete'`):
    // remove from upserts and mark as a direct optimistic delete.
    state.pendingOptimisticUpserts.delete(key);
    state.pendingOptimisticDirectUpserts.delete(key);
    state.pendingOptimisticDeletes.add(key);
    state.pendingOptimisticDirectDeletes.add(key);
  }
  state.recomputeOptimisticState(true);
}

export function hydrateEssentialsFromLocalStorage(): boolean {
  try {
    let hadData = false;

    // Tombstones first: they decide which collections survive a hydration.
    loadCollectionTombstones();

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
      // Tombstoned (deleted) collections are dropped here too: the
      // localStorage snapshot can be one write behind the delete.
      if (Array.isArray(cols) && cols.length > 0) {
        bulkLoad(
          collectionsCollection,
          cols.filter((col) => !collectionTombstones.has(col?.id)),
        );
        hadData = true;
      }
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

// Facet STRUCTURE version: bumped when tags are added/removed (index rebuild).
// Memos that derive tag/domain lists depend on this — NOT on rating changes.
let _facetStructureVersion = 0;

export function getFacetStructureVersion(): number {
  return _facetStructureVersion;
}

export function invalidateLinkFacetIndexes() {
  linkFacetsByLinkId = null;
  tagDefIds = null;
  _facetStructureVersion++;
}

// Link facet change notification system.
// Components subscribe via useSyncExternalStore to re-render when ratings/tags change.
// This is a module-level signal, NOT in React context, so only subscribing components update.
// Per-link versions let row components re-render only when THEIR link changed.
let _linkFacetVersion = 0;
const _linkVersions = new Map<string, number>();
const _linkFacetListeners = new Set<() => void>();

export function getLinkFacetVersion(): number {
  return _linkFacetVersion;
}

export function getLinkVersion(linkId: string): number {
  return _linkVersions.get(linkId) ?? 0;
}

export function subscribeLinkFacetChanges(callback: () => void): () => void {
  _linkFacetListeners.add(callback);
  return () => { _linkFacetListeners.delete(callback); };
}

export function notifyLinkFacetChange(linkId?: string) {
  _linkFacetVersion++;
  if (linkId) _linkVersions.set(linkId, (_linkVersions.get(linkId) ?? 0) + 1);
  _linkFacetListeners.forEach(cb => cb());
}

// Links-collection change signal, shared by every subscriber through a single
// TanStack subscription (versions only advance while someone is listening).
let _linksVersion = 0;
const _linksListeners = new Set<() => void>();
let _linksUnsub: (() => void) | null = null;

export function getLinksVersion(): number {
  return _linksVersion;
}

export function subscribeLinksChanges(callback: () => void): () => void {
  _linksListeners.add(callback);
  if (!_linksUnsub) {
    const sub = linksCollection.subscribeChanges(() => {
      _linksVersion++;
      _linksListeners.forEach((cb) => cb());
    });
    _linksUnsub = () => sub.unsubscribe();
  }
  return () => {
    _linksListeners.delete(callback);
    if (_linksListeners.size === 0 && _linksUnsub) {
      _linksUnsub();
      _linksUnsub = null;
    }
  };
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

/** Override-aware rating for a link (0-5). Used by enrichment and rating sorts. */
export function getLinkRatingValue(linkId: string): number {
  const override = ratingOverrides.get(linkId);
  if (override !== undefined) return override;
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(linkId) ?? [];
  const ratingFacet = facets.find((f) => {
    const def = facetsCollection.get(f.facetDefinitionId);
    return def?.type === "rating" && f.numericValue !== null;
  });
  return ratingFacet ? Math.round((ratingFacet.numericValue ?? 0) / RATING_SCALE) : 0;
}

export function enrichLink(link: LinkRecord): EnrichedLink {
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

// Per-record timestamp cache — parse ISO dates once per link object instead of
// per comparison inside filter/sort hot loops.
type LinkTimestamps = { cap: number; vis: number; mod: number };
const timestampCache = new WeakMap<LinkRecord, LinkTimestamps>();

function getTimestamps(link: LinkRecord): LinkTimestamps {
  let ts = timestampCache.get(link);
  if (!ts) {
    ts = {
      cap: link.capturedAt ? new Date(link.capturedAt).getTime() : 0,
      vis: link.lastVisitedAt ? new Date(link.lastVisitedAt).getTime() : 0,
      mod: link.lastModifiedAt ? new Date(link.lastModifiedAt).getTime() : 0,
    };
    timestampCache.set(link, ts);
  }
  return ts;
}

// Date filter bounds parsed once per search, not once per link.
type DateBounds = {
  capturedAfter: number;
  capturedBefore: number;
  visitedAfter: number;
  lastModifiedAfter: number;
} | null;

function parseDateBounds(filters: FilterRules): DateBounds {
  const df = filters.dateFilters;
  if (!df) return null;
  return {
    capturedAfter: df.capturedAfter ? new Date(df.capturedAfter).getTime() : -Infinity,
    capturedBefore: df.capturedBefore ? new Date(df.capturedBefore).getTime() : Infinity,
    visitedAfter: df.visitedAfter ? new Date(df.visitedAfter).getTime() : -Infinity,
    lastModifiedAfter: df.lastModifiedAfter ? new Date(df.lastModifiedAfter).getTime() : -Infinity,
  };
}

/** True when these filters depend on rating data (so memos can include the
 *  rating version in deps only when relevant). */
export function filtersUseRating(filters: FilterRules): boolean {
  if (filters.ratingFilters && filters.ratingFilters.length > 0) return true;
  if (filters.sort?.field === "rating") return true;
  if (filters.multiSort?.some((s) => s.field === "rating")) return true;
  return false;
}

function matchLink(link: LinkRecord, filters: FilterRules, dateBounds: DateBounds): boolean {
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

  if (filters.textFilters && filters.textFilters.length > 0) {
    for (const tf of filters.textFilters) {
      const needle = tf.value.trim().toLowerCase();
      if (!needle) continue;
      let hay = "";
      switch (tf.field) {
        case "title": hay = link.title ?? ""; break;
        case "url": hay = link.url ?? ""; break;
        case "domain":
          try { hay = new URL(link.url).hostname; } catch { hay = link.url ?? ""; }
          break;
        case "notes": hay = link.description ?? ""; break;
      }
      if (!hay.toLowerCase().includes(needle)) return false;
    }
  }

  if (dateBounds) {
    const ts = getTimestamps(link);
    if (ts.cap < dateBounds.capturedAfter) return false;
    if (ts.cap > dateBounds.capturedBefore) return false;
    if (link.lastVisitedAt && ts.vis < dateBounds.visitedAfter) return false;
    if (link.lastModifiedAt && ts.mod < dateBounds.lastModifiedAfter) return false;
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

  if (filters.tagGroups && filters.tagGroups.length > 0) {
    const linkTags = getLinkTags(link.id);
    if (!filters.tagGroups.every((group) => group.some((t) => linkTags.includes(t)))) return false;
  } else if (filters.tags && filters.tags.length > 0) {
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
      const min = starBound(rf.min);
      const max = starBound(rf.max);
      if (min !== undefined && linkRating < min) return false;
      if (max !== undefined && linkRating > max) return false;
    }
  }

  return true;
}

/** All link-facet rows for a link via the prebuilt index (O(1) lookup instead
 *  of scanning the full linkFacets collection). */
export function getLinkFacetsForLink(linkId: string): LinkFacetRecord[] {
  ensureIndexes();
  return linkFacetsByLinkId!.get(linkId) ?? [];
}

export function getLinkTagCount(linkId: string): number {
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(linkId);
  if (!facets) return 0;
  let n = 0;
  for (const lf of facets) if (tagDefIds!.has(lf.facetDefinitionId)) n++;
  return n;
}

function getLinkTags(linkId: string): string[] {
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(linkId) ?? [];
  return facets
    .filter((lf) => tagDefIds!.has(lf.facetDefinitionId))
    .map((lf) => facetsCollection.get(lf.facetDefinitionId)?.name ?? "")
    .filter(Boolean);
}

/** The generic "rating" facet name (what typed `rating:` filters produce). */
const GENERIC_RATING = "rating";

/**
 * Star rating (0-5) a rating filter compares against. The generic "rating"
 * name means "the link's rating" whatever the facet is called (imports use
 * "Starmarks Rating") and honors user overrides; unrated links count as 0 so
 * `rating:0` finds them. Other names target that specific rating facet.
 */
function getLinkRating(linkId: string, facetName: string): number | null {
  if (!facetName || facetName.toLowerCase() === GENERIC_RATING) return getLinkRatingValue(linkId);
  ensureIndexes();
  const facets = linkFacetsByLinkId!.get(linkId) ?? [];
  const lf = facets.find((f) => {
    const def = facetsCollection.get(f.facetDefinitionId);
    return def?.name === facetName && def?.type === "rating";
  });
  if (!lf || lf.numericValue === null) return null;
  return Math.round(lf.numericValue / RATING_SCALE);
}

/** Saved filters from older imports stored bounds on the 0-100 scale. */
function starBound(n: number | undefined): number | undefined {
  if (n === undefined) return undefined;
  return n > 5 ? Math.round(n / RATING_SCALE) : n;
}

/** Filter + sort + slice WITHOUT enrichment. Callers that render rows should
 *  enrich lazily per visible row (enrichLink is exported for that). */
export function searchLinksRaw(
  filters: FilterRules,
  limit: number,
  offset: number,
): { links: LinkRecord[]; total: number } {
  const dateBounds = parseDateBounds(filters);
  const allLinks = [...linksCollection.values()];
  const matching = allLinks.filter((l) => matchLink(l, filters, dateBounds));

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

  // Precompute rating lookups once — never call enrichLink inside a comparator.
  let ratingMap: Map<string, number> | null = null;
  if (sortPipeline.some((s) => s.field === "rating")) {
    ratingMap = new Map();
    for (const l of matching) ratingMap.set(l.id, getLinkRatingValue(l.id));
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
        case "last_visited":
          cmp = getTimestamps(a).vis - getTimestamps(b).vis;
          break;
        case "rating":
          cmp = (ratingMap!.get(a.id) ?? 0) - (ratingMap!.get(b.id) ?? 0);
          break;
        default:
          cmp = getTimestamps(a).cap - getTimestamps(b).cap;
      }
      if (cmp !== 0) return cmp * multiplier;
    }
    return 0;
  });

  const total = matching.length;
  const slice =
    limit === -1 ? matching : matching.slice(offset, offset + limit);

  return { links: slice, total };
}

export function searchLinks(
  filters: FilterRules,
  limit: number,
  offset: number,
): { links: EnrichedLink[]; total: number } {
  const { links, total } = searchLinksRaw(filters, limit, offset);
  return { links: links.map(enrichLink), total };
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

/**
 * Counts a click on a bookmark: bumps visit count / last visited locally right
 * away, then persists. `keepalive` lets the request outlive the click that
 * navigates away (or opens a tab), so the count isn't lost.
 */
export function recordVisit(linkId: string): void {
  const link = linksCollection.get(linkId);
  if (!link) return;
  const now = new Date().toISOString();
  linksCollection.update(linkId, (draft) => {
    draft.visitCount = (draft.visitCount ?? 0) + 1;
    draft.lastVisitedAt = now;
  });
  if (typeof fetch !== "function") return;
  fetch(`/api/links/${encodeURIComponent(linkId)}/visit`, { method: "POST", keepalive: true }).catch(() => {});
}
