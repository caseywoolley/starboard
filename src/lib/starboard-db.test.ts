import { describe, it, expect, beforeEach } from "vitest";
import {
  initCollections,
  hydrateLinks,
  hydrateCollections,
  hydrateFacets,
  hydrateLinkFacets,
  collectionsCollection,
  searchLinks,
  searchLinksRaw,
  enrichLink,
  setRatingOverride,
  notifyLinkFacetChange,
  getLinkVersion,
  getFacetStructureVersion,
  invalidateLinkFacetIndexes,
  filtersUseRating,
  upsertMany,
  bulkLoad,
  hydrateDomainFavicons,
  domainFaviconsCollection,
  type LinkRecord,
} from "@/lib/starboard-db";
import { findParamByKey, paramToToken } from "@/lib/omnibar-parameters";
import { compileTokens } from "@/lib/omnibar-compiler";

function makeLink(id: string, overrides: Partial<LinkRecord> = {}): LinkRecord {
  return {
    id,
    url: `https://example-${id}.com/page`,
    title: `Link ${id}`,
    originalTitle: null,
    description: null,
    faviconUrl: null,
    capturedAt: `2026-01-0${(Number(id) % 9) + 1}T00:00:00.000Z`,
    lastVisitedAt: null,
    lastModifiedAt: null,
    visitCount: 0,
    source: "manual",
    ...overrides,
  };
}

const RATING_DEF = { id: "def-rating", name: "rating", type: "rating", color: null };
const TAG_DEF = { id: "def-tag-foo", name: "foo", type: "tag", color: null };

describe("searchLinksRaw", () => {
  beforeEach(() => {
    initCollections();
    invalidateLinkFacetIndexes();
  });

  it("returns unenriched links honoring limit and offset", () => {
    hydrateLinks([
      makeLink("1", { capturedAt: "2026-01-01T00:00:00.000Z" }),
      makeLink("2", { capturedAt: "2026-01-02T00:00:00.000Z" }),
      makeLink("3", { capturedAt: "2026-01-03T00:00:00.000Z" }),
    ]);
    const { links, total } = searchLinksRaw({}, 2, 0);
    expect(total).toBe(3);
    expect(links).toHaveLength(2);
    // default sort: date_captured desc
    expect(links[0].id).toBe("3");
    expect(links[1].id).toBe("2");
    // raw records — no rating/tags fields
    expect((links[0] as any).rating).toBeUndefined();
    expect((links[0] as any).tags).toBeUndefined();

    const page2 = searchLinksRaw({}, 2, 2);
    expect(page2.links).toHaveLength(1);
    expect(page2.links[0].id).toBe("1");
  });

  it("limit -1 returns all matches", () => {
    hydrateLinks([makeLink("1"), makeLink("2"), makeLink("3")]);
    const { links } = searchLinksRaw({}, -1, 0);
    expect(links).toHaveLength(3);
  });

  it("sorts by rating using facet values and overrides", () => {
    hydrateLinks([makeLink("1"), makeLink("2"), makeLink("3")]);
    hydrateFacets([RATING_DEF]);
    hydrateLinkFacets([
      { id: "lf1", linkId: "1", facetDefinitionId: "def-rating", numericValue: 100, textContent: null }, // 5 stars
      { id: "lf2", linkId: "2", facetDefinitionId: "def-rating", numericValue: 40, textContent: null },  // 2 stars
    ]);
    const desc = searchLinksRaw({ sort: { field: "rating", direction: "desc" } } as any, -1, 0);
    expect(desc.links.map((l) => l.id)).toEqual(["1", "2", "3"]);

    // Override link 3 to 4 stars — must win over facet data
    setRatingOverride("3", 4);
    const after = searchLinksRaw({ sort: { field: "rating", direction: "desc" } } as any, -1, 0);
    expect(after.links.map((l) => l.id)).toEqual(["1", "3", "2"]);
  });
});

describe("searchLinks (enriched, back-compat)", () => {
  beforeEach(() => {
    initCollections();
    invalidateLinkFacetIndexes();
  });

  it("returns enriched links with rating and tags", () => {
    hydrateLinks([makeLink("1")]);
    hydrateFacets([RATING_DEF, TAG_DEF]);
    hydrateLinkFacets([
      { id: "lf1", linkId: "1", facetDefinitionId: "def-rating", numericValue: 60, textContent: null },
      { id: "lf2", linkId: "1", facetDefinitionId: "def-tag-foo", numericValue: null, textContent: null },
    ]);
    const { links } = searchLinks({}, -1, 0);
    expect(links[0].rating).toBe(3);
    expect(links[0].tags).toEqual(["foo"]);
  });
});

describe("enrichLink export", () => {
  beforeEach(() => {
    initCollections();
    invalidateLinkFacetIndexes();
  });

  it("enriches a raw link record", () => {
    hydrateLinks([makeLink("1")]);
    hydrateFacets([RATING_DEF]);
    hydrateLinkFacets([
      { id: "lf1", linkId: "1", facetDefinitionId: "def-rating", numericValue: 80, textContent: null },
    ]);
    const enriched = enrichLink(makeLink("1"));
    expect(enriched.rating).toBe(4);
    expect(enriched.tags).toEqual([]);
  });
});

describe("per-link versions", () => {
  beforeEach(() => {
    initCollections();
    invalidateLinkFacetIndexes();
  });

  it("notifyLinkFacetChange(linkId) bumps only that link's version", () => {
    const a0 = getLinkVersion("a");
    const b0 = getLinkVersion("b");
    notifyLinkFacetChange("a");
    expect(getLinkVersion("a")).toBe(a0 + 1);
    expect(getLinkVersion("b")).toBe(b0);
  });

  it("facet structure version bumps on index invalidation, not on rating notify", () => {
    const s0 = getFacetStructureVersion();
    notifyLinkFacetChange("a");
    expect(getFacetStructureVersion()).toBe(s0);
    invalidateLinkFacetIndexes();
    expect(getFacetStructureVersion()).toBe(s0 + 1);
  });
});

describe("filtersUseRating", () => {
  it("detects rating sort and rating filters", () => {
    expect(filtersUseRating({ sort: { field: "rating", direction: "desc" } } as any)).toBe(true);
    expect(filtersUseRating({ multiSort: [{ field: "rating", direction: "asc" }] } as any)).toBe(true);
    expect(filtersUseRating({ ratingFilters: [{ facetName: "rating", min: 3 }] } as any)).toBe(true);
    expect(filtersUseRating({ sort: { field: "title", direction: "asc" } } as any)).toBe(false);
    expect(filtersUseRating({} as any)).toBe(false);
  });
});

describe("field-specific text filters", () => {
  beforeEach(() => { initCollections(); invalidateLinkFacetIndexes(); });

  it("domain filter matches hostname only", () => {
    hydrateLinks([
      makeLink("1", { url: "https://news.ycombinator.com/item?id=1", title: "HN" }),
      makeLink("2", { url: "https://example.com/ycombinator", title: "Other" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "domain", value: "ycombinator" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });

  it("title filter matches title only, not url", () => {
    hydrateLinks([
      makeLink("1", { url: "https://a.com", title: "React Router" }),
      makeLink("2", { url: "https://react.dev", title: "Docs" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "title", value: "react" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });

  it("url filter matches full url", () => {
    hydrateLinks([
      makeLink("1", { url: "https://a.com/path/deep", title: "A" }),
      makeLink("2", { url: "https://b.com", title: "B" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "url", value: "deep" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });

  it("notes filter matches description", () => {
    hydrateLinks([
      makeLink("1", { description: "a note about karpathy", title: "A" }),
      makeLink("2", { title: "karpathy" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "notes", value: "karpathy" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });
});

describe("bulkLoad reconciliation", () => {
  function makeCollection(id: string, name: string) {
    return {
      id,
      name,
      description: null,
      filterRules: {} as any,
      displaySettings: { viewMode: "icons" } as any,
      omnibarTokens: [],
      layoutPosition: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
  }

  beforeEach(() => {
    initCollections();
  });

  it("evicts records absent from a fresh payload so deletions stay gone", () => {
    hydrateCollections([
      makeCollection("a", "A"),
      makeCollection("b", "B"),
      makeCollection("c", "C"),
    ]);
    expect([...collectionsCollection.values()].map((c) => c.id)).toEqual(["a", "b", "c"]);

    // "c" was deleted server-side; a fresh full snapshot omits it.
    hydrateCollections([
      makeCollection("a", "A"),
      makeCollection("b", "B"),
    ]);
    expect([...collectionsCollection.values()].map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("evicts everything when the fresh payload is empty", () => {
    hydrateCollections([
      makeCollection("a", "A"),
      makeCollection("b", "B"),
    ]);
    hydrateCollections([]);
    expect([...collectionsCollection.values()]).toHaveLength(0);
  });

  it("adds new records in the same pass", () => {
    hydrateCollections([makeCollection("a", "A")]);
    hydrateCollections([
      makeCollection("a", "A"),
      makeCollection("d", "D"),
    ]);
    expect([...collectionsCollection.values()].map((c) => c.id)).toEqual(["a", "d"]);
  });

  it("restores a record a staler snapshot evicted (localStorage → old IDB cache → fresh server)", () => {
    hydrateCollections([makeCollection("new", "Just created")]);
    hydrateCollections([]);
    hydrateCollections([makeCollection("new", "Just created")]);
    expect([...collectionsCollection.values()].map((c) => c.id)).toEqual(["new"]);
  });
});

describe("upsertMany", () => {
  beforeEach(() => {
    initCollections();
  });

  const fav = (domain: string, faviconData: string | null = null) => ({
    domain, userId: "local", faviconSource: "default" as const, faviconData, lastFetchedAt: null, updatedAt: "2026-01-01T00:00:00.000Z",
  });

  it("merges partial batches without evicting existing records", () => {
    hydrateDomainFavicons([fav("a.com", "AAA"), fav("b.com", "BBB")]);
    upsertMany(domainFaviconsCollection, [fav("c.com")]);
    upsertMany(domainFaviconsCollection, [fav("d.com")]);
    expect([...domainFaviconsCollection.keys()].sort()).toEqual(["a.com", "b.com", "c.com", "d.com"]);
    expect(domainFaviconsCollection.get("a.com")?.faviconData).toBe("AAA");
  });

  it("bulkLoad still reconciles a full snapshot", () => {
    hydrateDomainFavicons([fav("a.com"), fav("b.com")]);
    bulkLoad(domainFaviconsCollection, [fav("b.com")]);
    expect([...domainFaviconsCollection.keys()]).toEqual(["b.com"]);
  });
});

describe("rating filters from typed numbers", () => {
  const STARMARKS_RATING = { id: "def-sm-rating", name: "Starmarks Rating", type: "rating", color: null };
  const typed = (value: string) => {
    const token = paramToToken(findParamByKey("rating")!, value)!;
    return compileTokens([token]).filters;
  };
  const ids = (value: string) => searchLinksRaw(typed(value), -1, 0).links.map((l) => l.id).sort();

  beforeEach(() => {
    initCollections();
    invalidateLinkFacetIndexes();
    hydrateLinks([makeLink("r1"), makeLink("r2"), makeLink("r3"), makeLink("r4")]);
    hydrateFacets([STARMARKS_RATING]);
    hydrateLinkFacets([
      { id: "rf1", linkId: "r1", facetDefinitionId: "def-sm-rating", numericValue: 100, textContent: null },
      { id: "rf2", linkId: "r2", facetDefinitionId: "def-sm-rating", numericValue: 80, textContent: null },
      { id: "rf3", linkId: "r3", facetDefinitionId: "def-sm-rating", numericValue: 60, textContent: null },
    ]);
  });

  it("matches ratings stored on an imported, differently named rating facet", () => {
    expect(ids("5")).toEqual(["r1"]);
    expect(ids("4+")).toEqual(["r1", "r2"]);
    expect(ids("3-4")).toEqual(["r2", "r3"]);
  });

  it("treats unrated links as 0 stars and honors user overrides", () => {
    expect(ids("0")).toEqual(["r4"]);
    setRatingOverride("r4", 4);
    expect(ids("4")).toEqual(["r2", "r4"]);
    setRatingOverride("r4", 0);
  });

  it("reads legacy 0-100 bounds saved by older imports as stars", () => {
    const filters = { ratingFilters: [{ facetName: "Starmarks Rating", min: 80, max: 100 }] };
    expect(searchLinksRaw(filters as any, -1, 0).links.map((l) => l.id).sort()).toEqual(["r1", "r2"]);
  });
});
