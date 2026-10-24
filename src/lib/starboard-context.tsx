"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
  useSyncExternalStore,
} from "react";
import type { FilterRules, DisplaySettings, LayoutPosition } from "@/types";
import type { OmnibarToken } from "@/types/omnibar";
import type { Dashboard } from "@/lib/dashboards";
import {
  initCollections,
  hydrateLinks,
  hydrateCollections,
  hydrateFacets,
  hydrateLinkFacets,
  hydrateSettings,
  hydrateDomainFavicons,
  searchLinks as dbSearchLinks,
  linksCollection,
  collectionsCollection,
  facetsCollection,
  linkFacetsCollection,
  settingsCollection,
  domainFaviconsCollection,
  getDomainFavicon,
  upsertMany,
  hydrateEssentialsFromLocalStorage,
  persistEssentialsToLocalStorage,
  tombstoneCollection,
  untombstoneCollection,
  isCollectionTombstoned,
  invalidateLinkFacetIndexes,
  notifyLinkFacetChange,
  setRatingOverride,
  getRatingOverride,
  getLinkFacetsForLink,
} from "@/lib/starboard-db";
import { initPreloadCache, getCachedPreloadData, getCachedPreloadHash, hasCachedPreloadData, updatePreloadCache, updateCachedSettings, updateCachedCollections, getSyncState, setSyncState } from "@/lib/preload-cache";
import {
  queueCollectionOp,
  clearCollectionOp,
  flushPendingCollectionOps,
} from "@/lib/pending-collection-ops";
import { applyDeltaResponse, buildDeltaRequest, decideSyncAction, type ServerVersion, type SyncTableKey } from "@/lib/delta-client";
import { createAwayTracker, createRefreshThrottle, type RefreshThrottle } from "@/lib/refresh-throttle";
import { bustFaviconCache } from "@/components/favicon";
import type { EnrichedLink, SettingsRecord, DomainFaviconRecord } from "@/lib/starboard-db";

export type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
  omnibarTokens: OmnibarToken[];
  layoutPosition: LayoutPosition | null;
  dashboardId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateCollectionPayload = {
  name: string;
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
  omnibarTokens?: OmnibarToken[];
  description?: string | null;
  dashboardId?: string | null;
  layoutPosition?: LayoutPosition | null;
};

export type UpdateCollectionPayload = {
  name?: string;
  filterRules?: FilterRules;
  displaySettings?: DisplaySettings;
  omnibarTokens?: OmnibarToken[];
  description?: string | null;
  dashboardId?: string | null;
  layoutPosition?: LayoutPosition | null;
};

export type SettingsData = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  backgroundBlur: number;
  backgroundTintColor: string | null;
  backgroundTintStrength: number;
  theme: string;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
  density?: number;
  dashboards?: Dashboard[] | null;
};

export type Facet = {
  id: string;
  name: string;
  type: string;
  color: string | null;
};

export type Link = EnrichedLink;

interface StarboardContextValue {
  collections: SmartCollection[];
  settings: SettingsData | null;
  facets: Facet[];
  searchLinks: (
    filters: FilterRules,
    limit?: number,
    offset?: number,
  ) => { links: EnrichedLink[]; total: number };
  createCollection: (payload: CreateCollectionPayload) => Promise<any>;
  updateCollection: (id: string, payload: UpdateCollectionPayload) => Promise<any>;
  deleteCollection: (id: string) => Promise<void>;
  saveLayout: (updates: any[]) => Promise<void>;
  saveSettings: (payload: any) => Promise<any>;
  updateLink: (id: string, data: { title?: string; description?: string; originalTitle?: string }) => Promise<any>;
  updateRating: (linkId: string, rating: number) => void;
  addTag: (linkId: string, tagName: string) => Promise<any>;
  removeTag: (linkId: string, tagName: string) => Promise<void>;
  isReady: boolean;
  linksReady: boolean;
  getDomainFavicon: (domain: string) => DomainFaviconRecord | undefined;
  refetchFavicon: (domain: string) => Promise<void>;
  uploadCustomFavicon: (domain: string, file: File) => Promise<void>;
  toggleFaviconSource: (domain: string) => Promise<void>;
  removeCustomFavicon: (domain: string) => Promise<void>;
}

function settingsToData(s: SettingsRecord | null): SettingsData | null {
  if (!s) return null;
  return {
    backgroundImage: s.backgroundImage,
    backgroundOverlayOpacity: s.backgroundOverlayOpacity,
    backgroundBlur: s.backgroundBlur ?? 0,
    backgroundTintColor: s.backgroundTintColor ?? null,
    backgroundTintStrength: s.backgroundTintStrength ?? 0,
    theme: s.theme,
    glassOpacity: s.glassOpacity,
    glassBlur: s.glassBlur,
    glassShadow: s.glassShadow,
    density: s.density ?? 2,
    dashboards: s.dashboards ?? null,
  };
}

// A settings row counts as "default" when every customizable field equals a
// fresh DB row's defaults. A default row is created lazily in Neon (or comes
// back null from an ephemeral DB) and must never clobber a customized local row.
function isDefaultSettings(s: any): boolean {
  if (!s || typeof s !== "object") return true;
  const bgImage = s.backgroundImage ?? null;
  return (
    (s.theme ?? "glass-dark") === "glass-dark" &&
    (s.glassOpacity ?? 75) === 75 &&
    (s.glassBlur ?? 20) === 20 &&
    (s.glassShadow ?? 30) === 30 &&
    (s.density ?? 2) === 2 &&
    (s.backgroundOverlayOpacity ?? 0) === 0 &&
    (s.backgroundBlur ?? 0) === 0 &&
    (s.backgroundTintStrength ?? 0) === 0 &&
    bgImage === null
  );
}

// Local-first settings merge. The locally persisted row wins unless the incoming
// server row is *customized* AND strictly newer (by updatedAt) — a fresh
// default/empty server settings row must never wipe the user's chosen theme.
function mergeSettings(
  local: SettingsRecord | null | undefined,
  server: any | null | undefined
): SettingsRecord | null | undefined {
  const l = local ?? null;
  const s = server ?? null;
  if (!l) return s;
  if (!s) return l;
  const pick = (): SettingsRecord => {
    if (isDefaultSettings(s) && !isDefaultSettings(l)) return l;
    if (isDefaultSettings(l) && !isDefaultSettings(s)) return s;
    const lu = l.updatedAt ? new Date(l.updatedAt).getTime() : 0;
    const su = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
    return su > lu && lu > 0 ? s : l;
  };
  const winner = pick();
  // Pages are created server-side (legacy board migration) even when the theme
  // row from this device wins, so never let a row without pages drop them.
  const other = winner === l ? s : l;
  if (winner.dashboards == null && other?.dashboards != null) return { ...winner, dashboards: other.dashboards };
  return winner;
}

// A response body is not guaranteed to be JSON: an error page, a proxy error
// or an empty body all show up as invalid JSON. Parsing must never throw —
// the caller gets `null` instead of a SyntaxError.
function parseJsonBody(text: string): any | null {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function collectionToData(c: any): SmartCollection {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    filterRules: c.filterRules,
    displaySettings: c.displaySettings,
    omnibarTokens: Array.isArray(c.omnibarTokens) ? c.omnibarTokens : [],
    layoutPosition: c.layoutPosition,
    dashboardId: c.dashboardId ?? null,
    createdAt: new Date(c.createdAt),
    updatedAt: new Date(c.updatedAt),
  };
}

type Snapshot = {
  collections: SmartCollection[];
  settings: SettingsData | null;
  facets: Facet[];
};

// Dirty flag set by collection change notifications. getSnapshot only rebuilds
// (and only returns a new object identity) after an actual change — no
// JSON.stringify diffing on the hot notification path.
let snapshotDirty = true;

function subscribeToCollections(callback: () => void) {
  const onChange = () => {
    snapshotDirty = true;
    callback();
  };
  const unsub1 = collectionsCollection.subscribeChanges(onChange);
  const unsub2 = settingsCollection.subscribeChanges(onChange);
  const unsub3 = facetsCollection.subscribeChanges(onChange);
  return () => {
    unsub1.unsubscribe();
    unsub2.unsubscribe();
    unsub3.unsubscribe();
  };
}

const StarboardContext = createContext<StarboardContextValue | null>(null);

const EMPTY_SNAPSHOT: Snapshot = { collections: [], settings: null, facets: [] };

let cachedSnapshot: Snapshot = EMPTY_SNAPSHOT;

function getSnapshot(): Snapshot {
  if (!snapshotDirty) return cachedSnapshot;
  snapshotDirty = false;

  const cols = [...collectionsCollection.values()].map(collectionToData);
  const facs = [...facetsCollection.values()].map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    color: f.color,
  }));
  const settingsArr = [...settingsCollection.values()];
  const settings = settingsArr.length > 0 ? settingsToData(settingsArr[0] as SettingsRecord) : null;

  cachedSnapshot = { collections: cols, settings, facets: facs };
  return cachedSnapshot;
}

function getServerSnapshot(): Snapshot {
  return EMPTY_SNAPSHOT;
}

// Initialize in-memory TanStack DB collections + hydrate essentials from localStorage
// before any React code runs. This is synchronous — sub-ms for 10-50 collections.
let essentialsReady = false;
try {
  initCollections();
  if (typeof window !== "undefined") {
    essentialsReady = hydrateEssentialsFromLocalStorage();
  }
} catch (e) {
  console.error("[sb] init FAILED", e);
}

// The version probe and the IndexedDB read are independent, so both start as
// soon as this module evaluates — before React hydrates — instead of the fetch
// waiting behind the IndexedDB open + read. A no-change boot transfers only the
// tiny version JSON; the full /api/preload download is now the exception.
async function fetchPreloadText(): Promise<string> {
  let res = await fetch("/api/preload");
  if (res.status === 401) {
    // Clerk's __session JWT lives ~60s; on a stale tab the first request can
    // race the client-side refresh. One delayed retry covers that window.
    await new Promise((r) => setTimeout(r, 800));
    res = await fetch("/api/preload");
  }
  if (!res.ok) throw new Error(`preload HTTP ${res.status}`);
  return res.text();
}

// Tiny "did anything change?" probe. Never throws: a failure means "we cannot
// tell right now", and the caller keeps the cached library (the next visible
// check retries) rather than downloading the whole library.
async function fetchPreloadVersion(): Promise<ServerVersion | null> {
  const request = () => fetch("/api/preload/version");
  try {
    let res = await request();
    if (res.status === 401) {
      await new Promise((r) => setTimeout(r, 800));
      res = await request();
    }
    if (!res.ok) return null;
    const body = await res.json();
    if (!body || typeof body !== "object" || typeof (body as any).schema !== "number") return null;
    return body as ServerVersion;
  } catch {
    return null;
  }
}

let bootVersion: Promise<ServerVersion | null> | null = null;
let bootCache: Promise<void> | null = null;
if (typeof window !== "undefined" && typeof fetch === "function") {
  bootVersion = fetchPreloadVersion();
  bootCache = initPreloadCache();
}

function takeBootVersion(): Promise<ServerVersion | null> {
  const p = bootVersion ?? fetchPreloadVersion();
  bootVersion = null;
  return p;
}

export function StarboardProvider({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(essentialsReady);
  const [linksReady, setLinksReady] = useState(false);

  const snapshot = useSyncExternalStore(subscribeToCollections, getSnapshot, getServerSnapshot);

  // Gate for the light refresh below: nothing runs before boot finishes, only
  // one refresh at a time, and at most one every 15s.
  const bootFinishedRef = useRef(false);
  const throttleRef = useRef<RefreshThrottle | null>(null);
  if (throttleRef.current === null) throttleRef.current = createRefreshThrottle(15_000);

  // Refs keep boot and the refresh stable across renders; the sync pipeline
  // always reads live collection state at call time, so the latest version is
  // enough.
  const syncCheckRef = useRef(runSyncCheck);
  useEffect(() => {
    syncCheckRef.current = runSyncCheck;
  });

  // Preload: populate links from the IndexedDB cache (first paint), then
  // reconcile with the server via the tiny version probe — a bucketed delta
  // when possible, a full snapshot only when required (no cache, schema drift,
  // stale state, or a 409/failed delta).
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const versionPromise = takeBootVersion();
      await (bootCache ?? initPreloadCache());
      if (cancelled) return;

      if (hasCachedPreloadData()) {
        const cached = getCachedPreloadData()!;
        hydrateLinks(cached.links ?? []);
        // Collection mutations write localStorage on every change while the
        // IndexedDB snapshot is only rewritten on preload, so localStorage wins.
        if (collectionsCollection.size === 0) hydrateCollections(cached.collections ?? []);
        hydrateFacets(cached.facets ?? []);
        hydrateLinkFacets(cached.linkFacets ?? []);
        const cachedSettings = mergeSettings(
          [...settingsCollection.values()][0] as SettingsRecord,
          cached.settings ?? null
        );
        hydrateSettings(cachedSettings ?? null);
        hydrateDomainFavicons(cached.domainFavicons ?? []);
        persistSettings(cachedSettings);
        if (!cancelled) setLinksReady(true);
      }

      try {
        await syncCheckRef.current(versionPromise);
      } catch (e) {
        // Do not crash the app. We already hydrated whatever we had from cache.
        // This is expected during schema drift in dev or temporary network issues.
        console.warn("[sb] preload sync failed (continuing from cache):", e);
      }

      if (!cancelled) {
        setLinksReady(true);
        bootFinishedRef.current = true;
      }

      // Replay collection mutations that never reached the server (a DB
      // outage, a dropped connection). Fire-and-forget: the local state is
      // already correct, the queue is only about the server catching up.
      flushPendingCollectionOps().catch((e) =>
        console.warn("[sb] pending collection flush failed:", e),
      );

      warmFaviconCache([]);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Replay the pending collection queue whenever the connection may be back:
  // when the browser comes back online and when the tab becomes visible again.
  useEffect(() => {
    const flush = () => {
      flushPendingCollectionOps().catch((e) =>
        console.warn("[sb] pending collection flush failed:", e),
      );
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") flush();
    };
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Live refresh: a cheap version probe when the tab/window is revisited after
  // >= 2 min away (15s single-flight throttle; no 60s poll). The version →
  // (none | delta | full) pipeline then applies whatever changed; a no-change
  // check transfers only the tiny version JSON and touches no collections or
  // IndexedDB. A full /api/preload download is never triggered by polling when
  // the cache is healthy.
  const checkForUpdates = useCallback(() => {
    const throttle = throttleRef.current;
    if (!throttle || !bootFinishedRef.current || !throttle.canRefresh()) return;
    throttle.noteStarted();
    syncCheckRef.current(fetchPreloadVersion())
      .catch((e) => console.warn("[sb] update check failed:", e))
      .finally(() => throttle.noteFinished());
  }, []);

  useEffect(() => {
    // No polling: an open tab never refreshes itself. Returning to a tab (or
    // refocusing the window) triggers one cheap version probe, but only when it
    // was away for >= 2 minutes (AWAY_REFRESH_MS). Quick tab flips cost nothing.
    const away = createAwayTracker();
    const tryRefresh = () => {
      if (!away.noteReturn()) return;
      // Hydrating while the user is dragging/resizing a card would fight the
      // grid; documentElement carries `sb-dragging` during those interactions.
      if (document.documentElement.classList.contains("sb-dragging")) return;
      checkForUpdates();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") tryRefresh();
      else away.noteAway();
    };
    const onFocus = () => tryRefresh();
    const onBlur = () => away.noteAway();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
    };
  }, [checkForUpdates]);

  /**
   * One reconcile pass driven by an already-started version probe.
   *   none  → nothing (no cache writes, no row egress)
   *   delta → fetch and apply only the changed buckets
   *   full  → the existing full-snapshot path
   */
  async function runSyncCheck(versionPromise: Promise<ServerVersion | null>): Promise<void> {
    if (!hasCachedPreloadData()) {
      // First load / no cache: the full snapshot is the only way to paint.
      await applyFullPreload();
      return;
    }
    const version = await versionPromise;
    // Could not reach the probe: keep the cache and let the next visible check
    // retry rather than downloading the whole library.
    if (!version) return;

    const decision = decideSyncAction({
      hasCache: true,
      state: getSyncState(),
      serverVersion: version,
      now: Date.now(),
    });
    if (decision.action === "none") return;
    if (decision.action === "full") {
      // Only reachable for schema drift / a stale state — never from a healthy poll.
      console.info(`[sb] full preload (${decision.reason})`);
      await applyFullPreload();
      return;
    }
    await applyDelta(decision.tables);
  }

  async function applyFullPreload(): Promise<void> {
    const text = await fetchPreloadText();
    await applyPreload(text);
  }

  async function applyDelta(tables: SyncTableKey[]): Promise<void> {
    const state = getSyncState();
    const base = getCachedPreloadData();
    if (!state || !base) {
      await applyFullPreload();
      return;
    }

    let response: any = null;
    try {
      const res = await fetch("/api/preload/delta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildDeltaRequest(state, tables)),
      });
      // 409 = full-reload-required; any non-OK falls back to the full snapshot.
      if (!res.ok) throw new Error(`delta HTTP ${res.status}`);
      response = await res.json();
    } catch (e) {
      console.warn("[sb] delta sync failed, falling back to full preload:", e);
      await applyFullPreload();
      return;
    }

    try {
      const merged = applyDeltaResponse(base, state, response);
      // Same hydrate/persist path as a full preload (settings merge + empty
      // guard + local-only upload all stay correct).
      await applyPreloadData(merged.snapshot, { force: true });
      await setSyncState(merged.state);
    } catch (e) {
      console.warn("[sb] delta apply failed, falling back to full preload:", e);
      await applyFullPreload();
    }
  }

  /**
   * Applies a /api/preload payload (or a merged delta snapshot) to the
   * in-memory collections and cache. Shared by boot, live refresh and the delta
   * path so the settings merge, empty-preload guard, local-only upload and
   * cache writes all behave identically.
   *
   * `force` bypasses the byte-identical hash skip because a delta-merged
   * snapshot has no fresh /api/preload text to compare.
   */
  async function applyPreloadData(data: any, opts: { hash?: number | null; force?: boolean } = {}): Promise<void> {
    const hadCache = hasCachedPreloadData();
    const shouldRefresh = opts.force === true || !hadCache || opts.hash !== getCachedPreloadHash();

    // An empty/default /api/preload (a fresh Neon DB with no links, collections,
    // or facets) is just the initial state. It must never wipe a richer client
    // library, but it still carries authoritative settings and, for a brand-new
    // device, is the correct empty library.
    const emptyPreload = isDefaultEmptyPreload(data);
    const canReplaceLibrary = shouldRefresh && !(emptyPreload && hadCache);
    // ── Settings: ALWAYS merge against the fresh server snapshot. ──
    // Settings are the one client-side choice that survives preload, but a
    // customized, newer server row (e.g. the theme changed on another device)
    // must win. mergeSettings keeps LWW + "customized beats default" semantics,
    // and we persist the merged winner locally.
    const deviceSettings = [...settingsCollection.values()][0] as SettingsRecord;
    const serverSettings = data.settings ?? null;
    const mergedSettings = mergeSettings(deviceSettings, serverSettings);
    const settingsSelected = serverSettings !== mergedSettings;
    if (settingsSelected) data = { ...data, settings: mergedSettings };

    // ── Library: only replace-hydrate when the server payload is real data or
    //    this device has nothing cached. bulkLoad is a full-snapshot
    //    reconciler, so we must never feed it an empty subset that would evict
    //    local-only links. ──
    if (canReplaceLibrary) {
      hydrateLinks(data.links ?? []);
      hydrateCollections(data.collections ?? []);
      hydrateFacets(data.facets ?? []);
      hydrateLinkFacets(data.linkFacets ?? []);
      hydrateSettings(mergedSettings ?? null);
      hydrateDomainFavicons(data.domainFavicons ?? []);
    } else {
      // Server library is empty and we already have a cached library: keep it,
      // but still apply the merged settings so a theme change on another device
      // shows up here without wiping local bookmarks.
      hydrateSettings(mergedSettings ?? null);
    }
    persistSettings(mergedSettings);
    persistEssentialsToLocalStorage();

    // If the merge winner came from this device (local is customized or newer
    // than the server row), push it up so a stale server row doesn't clobber it
    // on another device. Only PATCH when local actually won. Fire-and-forget.
    if (settingsSelected && mergedSettings != null) {
      syncSettingsToServer(mergedSettings).catch((e) =>
        console.warn("[sb] settings PATCH on preload failed:", e)
      );
    }

    // The server's `sync` fingerprint must never live inside the library cache;
    // it is persisted separately via setSyncState so deltas work next time.
    const { sync: incomingSync, ...libraryData } = data;
    if (canReplaceLibrary) {
      updatePreloadCache(libraryData, opts.hash ?? null).catch(() => {});
    } else {
      // Just refresh the cached settings (and hash) without touching the
      // authoritative local library rows.
      updateCachedSettings(mergedSettings, opts.hash ?? null).catch(() => {});
      // Push local-only library rows up to Neon so a second device can fetch
      // them via /api/preload. Fire-and-forget — never blocks first paint.
      uploadLocalOnlyToServer(data).catch((e) =>
        console.warn("[sb] local-only library upload failed:", e)
      );
    }
    if (incomingSync && typeof incomingSync === "object") {
      setSyncState({
        schema: incomingSync.schema,
        tokens: incomingSync.tokens,
        buckets: incomingSync.buckets,
        syncedAt: Date.now(),
      }).catch(() => {});
    }
  }

  /** Applies a raw /api/preload body; the wrapper only computes the content
   *  hash used to skip a byte-identical re-hydrate. */
  async function applyPreload(text: string): Promise<void> {
    const freshHash = hashString(text);
    const data = JSON.parse(text);
    await applyPreloadData(data, { hash: freshHash });
  }

  function hashString(s: string): number {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h;
  }

  // True when a /api/preload payload contains no real library data (no links,
  // collections, facets, or link-facets). Such a payload on Vercel is just the
  // default/empty state of an ephemeral sqlite DB and must not override a
  // populated client cache. Settings alone (even a default row) don't count as
  // "real data" here — a custom setting only matters if it already lives
  // client-side, and the provider preserves that via localStorage + IndexedDB.
  function isDefaultEmptyPreload(data: any): boolean {
    if (data == null) return true;
    const counts =
      (data.links?.length ?? 0) +
      (data.collections?.length ?? 0) +
      (data.facets?.length ?? 0) +
      (data.linkFacets?.length ?? 0);
    return counts === 0;
  }

  // Push a settings row up to Neon (PATCH). Called on preload when the merge
  // winner came from this device so a stale server row can't clobber it later.
  async function syncSettingsToServer(s: any) {
    const payload = {
      backgroundImage: s.backgroundImage ?? null,
      backgroundOverlayOpacity: s.backgroundOverlayOpacity ?? 0,
      backgroundBlur: s.backgroundBlur ?? 0,
      backgroundTintColor: s.backgroundTintColor ?? null,
      backgroundTintStrength: s.backgroundTintStrength ?? 0,
      theme: s.theme ?? "glass-dark",
      glassOpacity: s.glassOpacity ?? 75,
      glassBlur: s.glassBlur ?? 20,
      glassShadow: s.glassShadow ?? 30,
      density: s.density ?? 2,
    };
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`settings PATCH HTTP ${res.status}`);
  }

  // Local-first library sync: after a signed-in /api/preload returns an
  // empty/default library (or one missing rows we have locally), push the
  // local-only links/collections/facets/link-facets up to Neon so a second
  // device (e.g. iPhone) can load them on its next preload. One (or a few
  // chunked) bulk upsert request — never thousands of sequential POST
  // /api/links. The local-only computation uses the fresh server snapshot
  // (`serverData`), so rows already on Neon are never re-sent.
  async function uploadLocalOnlyToServer(serverData: any) {
    const serverLinks = new Set<string>((serverData?.links ?? []).map((l: any) => l.url));
    const serverCollections = new Set<string>((serverData?.collections ?? []).map((c: any) => c.id));
    const serverFacets = new Set<string>((serverData?.facets ?? []).map((f: any) => f.id));
    const serverLinkFacets = new Set<string>((serverData?.linkFacets ?? []).map((l: any) => l.id));

    const localLinks = [...linksCollection.values()].filter((l) => !serverLinks.has(l.url));
    // A tombstoned (deleted) collection must never be pushed back up: the
    // server may still list the row, and re-uploading it would resurrect the
    // collection the user just removed.
    const localCollections = [...collectionsCollection.values()].filter(
      (c) => !serverCollections.has(c.id) && !isCollectionTombstoned(c.id),
    );
    const localFacets = [...facetsCollection.values()].filter((f) => !serverFacets.has(f.id));
    const localLinkFacets = [...linkFacetsCollection.values()].filter((l) => !serverLinkFacets.has(l.id));

    if (localLinks.length === 0 && localCollections.length === 0 && localFacets.length === 0 && localLinkFacets.length === 0) {
      return;
    }

    // 1. Upload links first (the must-have for a second device), chunked so a
    //    large Starmarks library fits in a few bounded requests.
    const CHUNK = 300;
    for (let i = 0; i < localLinks.length; i += CHUNK) {
      const res = await fetch("/api/links/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ links: localLinks.slice(i, i + CHUNK) }),
      });
      if (!res.ok) throw new Error(`bulk link upload HTTP ${res.status}`);
    }

    // 2. Supporting rows only after links exist, so link_facets.link_id foreign
    //    keys always resolve on Neon.
    if (localCollections.length > 0 || localFacets.length > 0 || localLinkFacets.length > 0) {
      const res = await fetch("/api/links/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collections: localCollections,
          facets: localFacets,
          linkFacets: localLinkFacets,
        }),
      });
      if (!res.ok) throw new Error(`bulk supporting-row upload HTTP ${res.status}`);
    }

    // 3. Re-fetch the authoritative snapshot (now including the just-uploaded
    //    rows) and write it to the IDB cache so a second device's next preload
    //    sees them. We do NOT replace-hydrate the in-memory library — the local
    //    rows are already the source of truth on this device. `no-store` is
    //    required so this never reads a stale /api/preload (max-age=15) copy.
    const snap = await fetch("/api/preload", { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => null);
    if (snap && typeof snap === "object") {
      const m = mergeSettings(
        [...settingsCollection.values()][0] as SettingsRecord,
        snap.settings ?? null
      );
      const { sync: snapSync, ...snapData } = snap;
      updatePreloadCache({ ...snapData, settings: m }, hashString(JSON.stringify(snap))).catch(() => {});
      if (snapSync && typeof snapSync === "object") {
        setSyncState({
          schema: snapSync.schema,
          tokens: snapSync.tokens,
          buckets: snapSync.buckets,
          syncedAt: Date.now(),
        }).catch(() => {});
      }
    }
  }

  function persistSettings(s: any) {
    if (s == null) return;
    try {
      localStorage.setItem("sb-settings", JSON.stringify(s));
    } catch {}
  }

  // Warm favicon cache: collect uncached domains and batch-fetch them in small
  // idle-scheduled chunks so we never block boot or hold a minutes-long request.
  function warmFaviconCache(prefetchedDomains: string[]) {
    const allLinks = [...linksCollection.values()];
    const cachedDomains = new Set([...domainFaviconsCollection.values()].map((d) => d.domain));
    const allDomains = new Set<string>();
    for (const link of allLinks) {
      try {
        const domain = new URL(link.url).hostname;
        if (!cachedDomains.has(domain)) allDomains.add(domain);
      } catch {}
    }
    const uncached = [...allDomains];
    if (uncached.length === 0) return;

    const CHUNK_SIZE = 50;
    let index = 0;

    const scheduleIdle = (fn: () => void) => {
      if (typeof requestIdleCallback === "function") requestIdleCallback(fn, { timeout: 2000 });
      else setTimeout(fn, 500);
    };

    const warmNextChunk = async () => {
      const chunk = uncached.slice(index, index + CHUNK_SIZE);
      index += CHUNK_SIZE;
      if (chunk.length === 0) return;
      try {
        const res = await fetch("/api/favicon/batch-warm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ domains: chunk }),
        });
        if (res.ok) {
          const data = await res.json();
          const warmed = data.results?.filter((r: any) => r.ok) ?? [];
          if (warmed.length > 0) {
            const now = new Date().toISOString();
            const records = warmed.map((r: any) => ({
              domain: r.domain,
              // Local cache records are keyed by domain; the real owner lives
              // in Postgres (the warm upsert uses the authenticated user id).
              userId: "local",
              faviconSource: "default" as const,
              faviconData: null,
              lastFetchedAt: now,
              updatedAt: now,
            }));
            upsertMany(domainFaviconsCollection, records);
          }
        }
      } catch (e) {
        console.warn("[sb] favicon warm chunk failed:", e);
      }
      if (index < uncached.length) scheduleIdle(warmNextChunk);
    };

    scheduleIdle(warmNextChunk);
  }

  const searchLinks = useCallback(
    (filters: FilterRules, limit = 50, offset = 0) => {
      return dbSearchLinks(filters, limit, offset);
    },
    [],
  );

  const updateRating = useCallback((linkId: string, rating: number) => {
    // 1. Optimistic: record the override and re-render immediately.
    //    enrichLink reads this override first, so the UI updates instantly and
    //    preload/bulkLoad can never clobber it.
    //    NOTE: we do NOT invalidate the link facet indexes because the override
    //    is stored in a separate Map, independent of the facet data.
    setRatingOverride(linkId, rating);
    notifyLinkFacetChange(linkId);

    // 2. Persist in the background. Fire-and-forget.
    fetch(`/api/links/${linkId}/rating`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating }),
    }).catch((error) => {
      console.error("Error persisting rating:", error);
    });
  }, []);

  const createCollection = useCallback(async (payload: CreateCollectionPayload) => {
    const tempId = crypto.randomUUID();
    const now = new Date().toISOString();
    collectionsCollection.insert({
      id: tempId,
      name: payload.name,
      description: payload.description ?? null,
      filterRules: payload.filterRules,
      displaySettings: payload.displaySettings,
      omnibarTokens: payload.omnibarTokens ?? [],
      layoutPosition: payload.layoutPosition ?? null,
      dashboardId: payload.dashboardId ?? null,
      createdAt: now,
      updatedAt: now,
    });
    persistEssentialsToLocalStorage();

    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`create collection HTTP ${res.status}`);
      const created = await res.json();
      if (!created?.id) throw new Error("create collection: response missing id");
      // Swap temp id for server id, keeping any layout the user set meanwhile.
      const local = collectionsCollection.get(tempId);
      if (local) collectionsCollection.delete(tempId);
      collectionsCollection.insert({
        id: created.id,
        name: local?.name ?? created.name,
        description: created.description ?? null,
        filterRules: local?.filterRules ?? payload.filterRules,
        displaySettings: local?.displaySettings ?? payload.displaySettings,
        omnibarTokens: local?.omnibarTokens ?? payload.omnibarTokens ?? [],
        layoutPosition: local?.layoutPosition ?? created.layoutPosition ?? null,
        dashboardId: local?.dashboardId ?? created.dashboardId ?? null,
        createdAt: created.createdAt ? new Date(created.createdAt * 1000 || created.createdAt).toISOString() : now,
        updatedAt: now,
      });
      persistEssentialsToLocalStorage();
      return created;
    } catch (e) {
      console.error("[createCollection] failed", e);
      return { id: tempId };
    }
  }, []);

  const updateCollection = useCallback(async (id: string, payload: UpdateCollectionPayload) => {
    // Optimistic local update. The collection may be gone (it was just
    // deleted), and TanStack DB throws when updating a missing key — so this
    // must never take the whole call down.
    if (collectionsCollection.get(id)) {
      try {
        collectionsCollection.update(id, (draft) => {
          if (payload.name !== undefined) draft.name = payload.name;
          if (payload.description !== undefined) draft.description = payload.description;
          if (payload.filterRules !== undefined) draft.filterRules = payload.filterRules;
          if (payload.displaySettings !== undefined) draft.displaySettings = payload.displaySettings;
          if (payload.omnibarTokens !== undefined) draft.omnibarTokens = payload.omnibarTokens;
          if (payload.dashboardId !== undefined) draft.dashboardId = payload.dashboardId;
          if (payload.layoutPosition !== undefined) draft.layoutPosition = payload.layoutPosition;
          draft.updatedAt = new Date().toISOString();
        });
      } catch (e) {
        console.warn("[updateCollection] local update failed:", e);
      }
    }
    persistEssentialsToLocalStorage();

    // The local change is the source of truth: a server failure never undoes it.
    // The mutation is queued and replayed later (see pending-collection-ops).
    try {
      const res = await fetch(`/api/collections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      // The body can be empty (a proxy/Next error page), so never call
      // res.json() unguarded — an empty body is a SyntaxError.
      const text = await res.text().catch(() => "");
      const parsed = parseJsonBody(text);
      if (!res.ok) {
        queueCollectionOp({ kind: "update", id, payload: payload as Record<string, unknown> });
        console.warn(
          `[updateCollection] server refused the update (kept local change, queued for retry): HTTP ${res.status}`,
        );
        return null;
      }
      return parsed;
    } catch (e) {
      queueCollectionOp({ kind: "update", id, payload: payload as Record<string, unknown> });
      console.warn("[updateCollection] failed (kept local change, queued for retry):", e);
      return null;
    }
  }, []);

  const deleteCollection = useCallback(async (id: string) => {
    const prev = collectionsCollection.get(id);
    if (!prev) return;
    collectionsCollection.delete(id);
    // Tombstone the id: the IndexedDB snapshot, a stale server payload or a
    // delta merge can all still list this collection, and without a tombstone
    // one of them brought it straight back after a refresh.
    tombstoneCollection(id);
    persistEssentialsToLocalStorage();
    // Keep the IndexedDB snapshot in step with the local truth, so it can
    // never be the source of a resurrection either.
    updateCachedCollections([...collectionsCollection.values()]).catch(() => {});
    try {
      const res = await fetch(`/api/collections/${id}`, { method: "DELETE" });
      if (res.status === 401 || res.status === 403) {
        // The server explicitly refused: the collection still exists there, so
        // put it back and lift the tombstone.
        untombstoneCollection(id);
        if (!collectionsCollection.get(id)) collectionsCollection.insert(prev);
        persistEssentialsToLocalStorage();
        updateCachedCollections([...collectionsCollection.values()]).catch(() => {});
        clearCollectionOp(id, "delete");
        console.warn(`[deleteCollection] refused by the server (restored): HTTP ${res.status}`);
        return;
      }
      if (res.ok || res.status === 404) {
        // Deleted (or already gone server-side).
        clearCollectionOp(id, "delete");
        return;
      }
      // 5xx (or any other non-OK): the server is unavailable, not the delete
      // invalid. Keep the collection deleted and replay the delete later.
      queueCollectionOp({ kind: "delete", id });
      console.warn(
        `[deleteCollection] server error (kept deleted, queued for retry): HTTP ${res.status}`,
      );
    } catch (e) {
      // Network error: the delete never reached the server, but the local
      // truth is "this collection is gone". Keep it deleted and retry later.
      queueCollectionOp({ kind: "delete", id });
      console.warn("[deleteCollection] failed (kept deleted, queued for retry):", e);
    }
  }, []);

  const saveLayout = useCallback(async (updates: any[]) => {
    for (const u of updates) {
      if (!collectionsCollection.get(u.id)) continue;
      collectionsCollection.update(u.id, (draft) => {
        draft.layoutPosition = u.layoutPosition;
      });
    }
    persistEssentialsToLocalStorage();
    try {
      await fetch("/api/collections/layout", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layouts: updates }),
      });
    } catch (e) {
      console.error("[saveLayout] persist failed (kept local layout):", e);
    }
  }, []);

  const saveSettings = useCallback(async (payload: any) => {
    // 1. Optimistic: apply locally FIRST. localStorage + IndexedDB + the
    //    TanStack settings collection are updated before/regardless of the
    //    server round-trip so a refresh can never lose the chosen settings.
    let merged;
    const now = new Date().toISOString();
    const existing = [...settingsCollection.values()];
    if (existing.length > 0) {
      settingsCollection.update(existing[0].id, (draft) => {
        Object.assign(draft, payload);
        // Bump updatedAt so the LWW settings merge always favors the freshest
        // local edit over a stale customized server row.
        draft.updatedAt = now;
      });
      merged = { ...existing[0], ...payload, updatedAt: now };
    } else {
      merged = { id: crypto.randomUUID(), ...payload, updatedAt: now };
      settingsCollection.insert(merged);
    }
    persistSettings(merged);
    // Keep the IndexedDB preload cache in sync so a refresh that hits an
    // empty/default /api/preload can't clobber the user's chosen settings.
    updateCachedSettings(merged).catch(() => {});

    // 2. Persist to the server in the background; a failure must not undo the
    //    optimistic local row (the next boot merge prefers customized local).
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        console.error("[saveSettings] server error", res.status, text);
        return merged;
      }

      const parsed = await res.json().catch(() => null);
      const updated = parsed && typeof parsed === "object" && parsed.id ? parsed : merged;

      if (updated && typeof updated === "object" && updated.id) {
        // Reconcile the server row (authoritative id + updatedAt).
        const current = [...settingsCollection.values()][0];
        if (current) {
          if (current.id !== updated.id) {
            settingsCollection.delete(current.id);
            settingsCollection.insert({ ...current, ...updated, id: updated.id });
          } else {
            settingsCollection.update(current.id, (draft) => {
              Object.assign(draft, updated);
            });
          }
        }
        persistSettings(updated);
        updateCachedSettings(updated).catch(() => {});
        return updated;
      }
    } catch (e) {
      console.error("[saveSettings] PATCH failed (kept optimistic local row):", e);
    }
    return merged;
  }, []);

  const refetchFavicon = useCallback(async (domain: string) => {
    const res = await fetch(`/api/favicon/${domain}/refetch`, { method: "POST" });
    if (!res.ok) throw new Error("Failed to refetch favicon");
    const data = await res.json();
    const now = new Date().toISOString();
    domainFaviconsCollection.update(domain, (draft) => {
      draft.faviconSource = "default";
      draft.faviconData = data.faviconData;
      draft.lastFetchedAt = now;
      draft.updatedAt = now;
    });
    bustFaviconCache(domain);
  }, []);

  const uploadCustomFavicon = useCallback(async (domain: string, file: File) => {
    const formData = new FormData();
    formData.append("favicon", file);
    const res = await fetch(`/api/favicon/${domain}/upload`, { method: "POST", body: formData });
    if (!res.ok) throw new Error("Failed to upload favicon");
    const data = await res.json();
    domainFaviconsCollection.update(domain, (draft) => {
      draft.faviconSource = "custom";
      draft.faviconData = data.faviconData;
      draft.updatedAt = new Date().toISOString();
    });
    bustFaviconCache(domain);
  }, []);

  const toggleFaviconSource = useCallback(async (domain: string) => {
    const res = await fetch(`/api/favicon/${domain}/toggle`, { method: "POST" });
    if (!res.ok) throw new Error("Failed to toggle favicon source");
    const data = await res.json();
    domainFaviconsCollection.update(domain, (draft) => {
      draft.faviconSource = data.faviconSource;
      draft.faviconData = data.faviconData;
      draft.updatedAt = new Date().toISOString();
    });
    bustFaviconCache(domain);
  }, []);

  const removeCustomFavicon = useCallback(async (domain: string) => {
    const res = await fetch(`/api/favicon/${domain}/custom`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to remove custom favicon");
    const data = await res.json();
    domainFaviconsCollection.update(domain, (draft) => {
      draft.faviconSource = "default";
      draft.faviconData = data.faviconData;
      draft.updatedAt = new Date().toISOString();
    });
    bustFaviconCache(domain);
  }, []);

  const updateLink = useCallback(async (id: string, data: { title?: string; description?: string; originalTitle?: string }) => {
    // Optimistic update: apply locally first
    const prev = linksCollection.get(id);
    if (prev) {
      linksCollection.update(id, (draft) => {
        if (data.title !== undefined) draft.title = data.title;
        if (data.description !== undefined) draft.description = data.description;
        if (data.originalTitle !== undefined) draft.originalTitle = data.originalTitle;
      });
    }

    // Persist to backend
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        console.error("Failed to update link:", res.status, await res.text());
      }
    } catch (error) {
      console.error("Error updating link:", error);
    }
  }, []);

  const addTag = useCallback(async (linkId: string, tagName: string) => {
    // Optimistic: ensure a facet def exists locally, then attach.
    let facetDef = [...facetsCollection.values()].find(
      (f) => f.name === tagName && f.type === "tag"
    );
    const tempFacetId = facetDef?.id ?? crypto.randomUUID();
    if (!facetDef) {
      facetsCollection.insert({ id: tempFacetId, name: tagName, type: "tag", color: null });
      facetDef = facetsCollection.get(tempFacetId);
    }
    const tempAttachId = crypto.randomUUID();
    linkFacetsCollection.insert({
      id: tempAttachId,
      linkId,
      facetDefinitionId: tempFacetId,
      numericValue: null,
      textContent: null,
    });
    invalidateLinkFacetIndexes();
    notifyLinkFacetChange(linkId);

    try {
      const res = await fetch(`/api/links/${linkId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagName }),
      });
      if (!res.ok) throw new Error("Failed to add tag");
      const { attachment, facetDef: serverDef } = await res.json();
      // Reconcile ids from the server (facet def may have pre-existed).
      if (serverDef && serverDef.id !== tempFacetId) {
        if (!facetsCollection.get(serverDef.id)) {
          facetsCollection.insert({ id: serverDef.id, name: serverDef.name, type: serverDef.type, color: serverDef.color ?? null });
        }
        facetsCollection.delete(tempFacetId);
      }
      linkFacetsCollection.delete(tempAttachId);
      linkFacetsCollection.insert({
        id: attachment.id,
        linkId: attachment.linkId,
        facetDefinitionId: attachment.facetDefinitionId,
        numericValue: null,
        textContent: null,
      });
      invalidateLinkFacetIndexes();
      notifyLinkFacetChange(linkId);
      return attachment;
    } catch (e) {
      console.error("[addTag] failed", e);
      return null;
    }
  }, []);

  const removeTag = useCallback(async (linkId: string, tagName: string) => {
    const res = await fetch(`/api/links/${linkId}/tags/${encodeURIComponent(tagName)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to remove tag");
    const tagDef = [...facetsCollection.values()].find(
      (f) => f.name === tagName && f.type === "tag"
    );
    if (tagDef) {
      const existingFacet = getLinkFacetsForLink(linkId).find(
        (lf) => lf.facetDefinitionId === tagDef.id
      );
      if (existingFacet) {
        linkFacetsCollection.delete(existingFacet.id);
        invalidateLinkFacetIndexes();
        notifyLinkFacetChange(linkId);
      }
    }
  }, []);

  const value = useMemo(
    (): StarboardContextValue => ({
      collections: snapshot.collections,
      settings: snapshot.settings,
      facets: snapshot.facets,
      searchLinks,
      createCollection,
      updateCollection,
      deleteCollection,
      saveLayout,
      saveSettings,
      updateLink,
      updateRating,
      addTag,
      removeTag,
      isReady,
      linksReady,
      getDomainFavicon,
      refetchFavicon,
      uploadCustomFavicon,
      toggleFaviconSource,
      removeCustomFavicon,
    }),
    [snapshot, searchLinks, createCollection, updateCollection, deleteCollection, saveLayout, saveSettings, updateLink, updateRating, addTag, removeTag, isReady, linksReady, refetchFavicon, uploadCustomFavicon, toggleFaviconSource, removeCustomFavicon],
  );

  return (
    <StarboardContext.Provider value={value}>{children}</StarboardContext.Provider>
  );
}

export function useStarboard() {
  const ctx = useContext(StarboardContext);
  if (!ctx) throw new Error("useStarboard must be used inside StarboardProvider");
  return ctx;
}

export const __test_settingsToData = settingsToData;
export const __test_mergeSettings = mergeSettings;
export const __test_isDefaultSettings = isDefaultSettings;
