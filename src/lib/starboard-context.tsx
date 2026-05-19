"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
  useSyncExternalStore,
} from "react";
import type { FilterRules, DisplaySettings, LayoutPosition } from "@/types";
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
  settingsCollection,
  domainFaviconsCollection,
  getDomainFavicon,
  bulkLoad,
} from "@/lib/starboard-db";
import { bustFaviconCache } from "@/components/favicon";
import { initFaviconStore, hydrateFaviconsFromPreload } from "@/lib/favicon-store";
import type { EnrichedLink, SettingsRecord, DomainFaviconRecord } from "@/lib/starboard-db";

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
  createCollection: (payload: any) => Promise<any>;
  updateCollection: (id: string, payload: any) => Promise<any>;
  deleteCollection: (id: string) => Promise<void>;
  saveLayout: (updates: any[]) => Promise<void>;
  saveSettings: (payload: any) => Promise<any>;
  isReady: boolean;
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
    theme: s.theme,
    glassOpacity: s.glassOpacity,
    glassBlur: s.glassBlur,
    glassShadow: s.glassShadow,
  };
}

function collectionToData(c: any): SmartCollection {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    filterRules: c.filterRules,
    displaySettings: c.displaySettings,
    layoutPosition: c.layoutPosition,
    createdAt: new Date(c.createdAt),
    updatedAt: new Date(c.updatedAt),
  };
}

type Snapshot = {
  collections: SmartCollection[];
  settings: SettingsData | null;
  facets: Facet[];
};

function subscribeToCollections(callback: () => void) {
  const unsub1 = collectionsCollection.subscribeChanges(callback);
  const unsub2 = settingsCollection.subscribeChanges(callback);
  const unsub3 = facetsCollection.subscribeChanges(callback);
  return () => {
    unsub1.unsubscribe();
    unsub2.unsubscribe();
    unsub3.unsubscribe();
  };
}

const StarboardContext = createContext<StarboardContextValue | null>(null);

const EMPTY_SNAPSHOT: Snapshot = { collections: [], settings: null, facets: [] };

let cachedSnapshot: Snapshot = EMPTY_SNAPSHOT;
let cachedSnapshotKey = "";

function getSnapshot(): Snapshot {
  const cols = [...collectionsCollection.values()].map(collectionToData);
  const facs = [...facetsCollection.values()].map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    color: f.color,
  }));
  const settingsArr = [...settingsCollection.values()];
  const settings = settingsArr.length > 0 ? settingsToData(settingsArr[0] as SettingsRecord) : null;

  const newSnapshot = { collections: cols, settings, facets: facs };
  const newKey = JSON.stringify(newSnapshot);

  if (newKey !== cachedSnapshotKey) {
    cachedSnapshot = newSnapshot;
    cachedSnapshotKey = newKey;
  }

  return cachedSnapshot;
}

function getServerSnapshot(): Snapshot {
  return EMPTY_SNAPSHOT;
}

// Initialize in-memory TanStack DB collections before any React code runs.
try {
  console.log("[sb] init starting");
  initCollections();
  console.log("[sb] init done");
} catch (e) {
  console.error("[sb] init FAILED", e);
}

export function StarboardProvider({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(false);

  const snapshot = useSyncExternalStore(subscribeToCollections, getSnapshot, getServerSnapshot);

  // Single preload on mount — after hydration, all reads are from memory
  useEffect(() => {
    console.log("[sb] useEffect running");
    let cancelled = false;

    // Initialize IndexedDB favicon store early — populates blob URL cache
    // from local database before the first render (zero network).
    initFaviconStore();

    (async () => {
      console.log("[sb] preload fetch starting...");
      try {
        const res = await fetch("/api/preload");
        console.log("[sb] preload status:", res.status);
        const data = await res.json();
        console.log("[sb] preload parsed, links:", data.links?.length);
        if (cancelled) return;
        // Hydrate blob URLs from preload data FIRST — this makes favicons
        // available synchronously before IndexedDB finishes loading.
        // Uses base64 faviconData from server to create blob URLs immediately.
        hydrateFaviconsFromPreload(data.domainFavicons ?? []);
        console.log("[sb] favicon blob URLs hydrated from preload");

        hydrateLinks(data.links ?? []);
        console.log("[sb] links hydrated");
        hydrateCollections(data.collections ?? []);
        hydrateFacets(data.facets ?? []);
        hydrateLinkFacets(data.linkFacets ?? []);
        hydrateSettings(data.settings ?? null);
        hydrateDomainFavicons(data.domainFavicons ?? []);
        console.log("[sb] hydration complete");

        // Warm uncached favicons in background — zero network calls during rendering
        warmFaviconCache([]);
      } catch (e) {
        console.error("[sb] preload error:", e);
      } finally {
        if (!cancelled) {
          console.log("[sb] setting isReady");
          setIsReady(true);
        }
      }
    })();
    return () => {
      console.log("[sb] useEffect cleanup");
      cancelled = true;
    };
  }, []);

  // Warm favicon cache: collect uncached domains and batch-fetch them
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

    (async () => {
      try {
        const res = await fetch("/api/favicon/batch-warm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ domains: uncached }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const warmed = data.results?.filter((r: any) => r.faviconData) ?? [];
        if (warmed.length === 0) return;
        const records = warmed.map((r: any) => ({
          domain: r.domain,
          userId: "dev-user",
          faviconSource: "default" as const,
          faviconData: r.faviconData,
          lastFetchedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }));
        bulkLoad(domainFaviconsCollection, records);
      } catch (e) {
        console.warn("[sb] favicon warm failed:", e);
      }
    })();
  }

  const searchLinks = useCallback(
    (filters: FilterRules, limit = 50, offset = 0) => {
      return dbSearchLinks(filters, limit, offset);
    },
    [],
  );

  const createCollection = useCallback(async (payload: any) => {
    const res = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const created = await res.json();
    collectionsCollection.insert({
      id: created.id,
      name: created.name,
      description: created.description ?? null,
      filterRules: payload.filterRules,
      displaySettings: payload.displaySettings ?? {
        viewMode: "list",
        showFavicon: true,
        showTitle: true,
        showDescription: false,
        showRating: false,
        showDates: false,
        showVisitCount: false,
        showSource: false,
        faviconSize: "sm",
      },
      layoutPosition: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return created;
  }, []);

  const updateCollection = useCallback(async (id: string, payload: any) => {
    const res = await fetch(`/api/collections/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const updated = await res.json();
    collectionsCollection.update(id, (draft) => {
      Object.assign(draft, {
        name: updated.name ?? draft.name,
        description: updated.description ?? draft.description,
        filterRules: payload.filterRules ?? draft.filterRules,
        displaySettings: payload.displaySettings ?? draft.displaySettings,
        updatedAt: new Date().toISOString(),
      });
    });
    return updated;
  }, []);

  const deleteCollection = useCallback(async (id: string) => {
    await fetch(`/api/collections/${id}`, { method: "DELETE" });
    collectionsCollection.delete(id);
  }, []);

  const saveLayout = useCallback(async (updates: any[]) => {
    await fetch("/api/collections/layout", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layouts: updates }),
    });
    for (const u of updates) {
      collectionsCollection.update(u.id, (draft) => {
        draft.layoutPosition = u.layoutPosition;
      });
    }
  }, []);

  const saveSettings = useCallback(async (payload: any) => {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const updated = await res.json();
    const existing = [...settingsCollection.values()];
    if (existing.length > 0) {
      settingsCollection.update(existing[0].id, (draft) => {
        Object.assign(draft, payload);
      });
    }
    return updated;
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
      isReady,
      getDomainFavicon,
      refetchFavicon,
      uploadCustomFavicon,
      toggleFaviconSource,
      removeCustomFavicon,
    }),
    [snapshot, searchLinks, createCollection, updateCollection, deleteCollection, saveLayout, saveSettings, isReady, refetchFavicon, uploadCustomFavicon, toggleFaviconSource, removeCustomFavicon],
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
