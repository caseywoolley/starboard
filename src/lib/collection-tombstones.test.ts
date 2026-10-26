// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import type { DisplaySettings, FilterRules } from "@/types";
import {
  initCollections,
  hydrateCollections,
  collectionsCollection,
  tombstoneCollection,
  untombstoneCollection,
  clearCollectionTombstones,
  isCollectionTombstoned,
  type CollectionRecord,
} from "@/lib/starboard-db";

function makeCollection(id: string, name: string): CollectionRecord {
  return {
    id,
    name,
    description: null,
    filterRules: {} as FilterRules,
    displaySettings: {
      viewMode: "icons",
      showFavicon: true,
      showTitle: true,
      showDescription: false,
      showRating: false,
      showDates: false,
      showVisitCount: false,
      showSource: false,
      showTags: false,
    } as DisplaySettings,
    omnibarTokens: [],
    layoutPosition: null,
    dashboardId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const ids = () => [...collectionsCollection.values()].map((c) => c.id).sort();

describe("deleted collection tombstones", () => {
  beforeEach(() => {
    localStorage.clear();
    clearCollectionTombstones();
    initCollections();
  });

  it("does not resurrect a deleted collection when a stale snapshot still lists it", () => {
    hydrateCollections([makeCollection("a", "A"), makeCollection("b", "B")]);
    expect(ids()).toEqual(["a", "b"]);

    tombstoneCollection("b");
    // A stale IndexedDB snapshot / out-of-date server payload still has "b".
    hydrateCollections([makeCollection("a", "A"), makeCollection("b", "B")]);
    expect(ids()).toEqual(["a"]);
  });

  it("survives a reload (tombstones are persisted in localStorage)", async () => {
    tombstoneCollection("b");
    expect(isCollectionTombstoned("b")).toBe(true);

    // A reload: a fresh module instance boots from localStorage.
    vi.resetModules();
    const reloaded = await import("@/lib/starboard-db");
    reloaded.initCollections();
    reloaded.hydrateEssentialsFromLocalStorage();
    expect(reloaded.isCollectionTombstoned("b")).toBe(true);

    reloaded.hydrateCollections([makeCollection("a", "A"), makeCollection("b", "B")]);
    expect([...reloaded.collectionsCollection.values()].map((c) => c.id)).toEqual(["a"]);
  });

  it("lets a collection back when the delete is undone", () => {
    hydrateCollections([makeCollection("b", "B")]);
    tombstoneCollection("b");
    untombstoneCollection("b");
    hydrateCollections([makeCollection("b", "B")]);
    expect(ids()).toEqual(["b"]);
  });

  it("records the tombstone so it can be rebuilt after a reload", () => {
    tombstoneCollection("b");
    expect(JSON.parse(localStorage.getItem("sb-collection-tombstones")!)).toEqual(["b"]);
  });
});
