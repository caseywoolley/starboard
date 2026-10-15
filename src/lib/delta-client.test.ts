import { describe, it, expect, beforeEach, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { domainFavicons, facetDefinitions, linkFacets, links, smartCollections, userSettings } from "@/db/schema";
import { bootstrapStatements, type StarboardDb } from "@/lib/db";
import { buildPreloadDelta, getPreloadTokens, type PreloadDeltaResponse } from "@/lib/delta-sync";
import { buildPreloadSnapshotFor } from "@/lib/preload-snapshot";
import {
  DELTA_SCHEMA_VERSION,
  FULL_RELOAD_MAX_AGE_MS,
  applyBucketedDelta,
  applyDeltaResponse,
  buildDeltaRequest,
  bucketOf,
  decideSyncAction,
  type DeltaResponse,
  type SyncBuckets,
  type SyncState,
  type SyncTableKey,
  type SyncTokens,
} from "@/lib/delta-client";

// ─── Fixtures ────────────────────────────────────────────────────────────────

const tokens = (over: Partial<SyncTokens> = {}): SyncTokens => ({
  links: "1:aaaa",
  linkFacets: "1:bbbb",
  domainFavicons: "1:cccc",
  small: "dddd",
  ...over,
});

const buckets = (over: Partial<SyncBuckets> = {}): SyncBuckets => ({
  links: {},
  linkFacets: {},
  domainFavicons: {},
  ...over,
});

const stateOf = (over: Partial<SyncState> = {}): SyncState => ({
  schema: DELTA_SCHEMA_VERSION,
  tokens: tokens(),
  buckets: buckets(),
  syncedAt: 1_000,
  ...over,
});

const versionOf = (over: Partial<{ schema: number; tokens: SyncTokens }> = {}) => ({
  schema: DELTA_SCHEMA_VERSION,
  tokens: tokens(),
  ...over,
});

// ─── decideSyncAction ────────────────────────────────────────────────────────

describe("decideSyncAction", () => {
  const now = 2_000;

  it("full-reloads when there is no cache", () => {
    expect(decideSyncAction({ hasCache: false, state: stateOf(), serverVersion: versionOf(), now })).toEqual({
      action: "full",
      reason: "no-cache",
    });
  });

  it("full-reloads when there is no sync state", () => {
    expect(decideSyncAction({ hasCache: true, state: null, serverVersion: versionOf(), now })).toEqual({
      action: "full",
      reason: "no-state",
    });
  });

  it("full-reloads when the stored state schema is unknown", () => {
    expect(
      decideSyncAction({ hasCache: true, state: stateOf({ schema: 99 }), serverVersion: versionOf(), now }),
    ).toEqual({ action: "full", reason: "schema-mismatch" });
  });

  it("full-reloads when the server schema differs from the stored one", () => {
    expect(
      decideSyncAction({ hasCache: true, state: stateOf(), serverVersion: versionOf({ schema: 2 }), now }),
    ).toEqual({ action: "full", reason: "server-schema-mismatch" });
  });

  it("full-reloads when the state is older than the max age", () => {
    const stale = stateOf({ syncedAt: now - FULL_RELOAD_MAX_AGE_MS - 1 });
    expect(decideSyncAction({ hasCache: true, state: stale, serverVersion: versionOf(), now })).toEqual({
      action: "full",
      reason: "stale-state",
    });
  });

  it("does not treat a state exactly at the max age as stale", () => {
    const atLimit = stateOf({ syncedAt: now - FULL_RELOAD_MAX_AGE_MS });
    expect(decideSyncAction({ hasCache: true, state: atLimit, serverVersion: versionOf(), now })).toEqual({
      action: "none",
    });
  });

  it("does nothing when every token is unchanged", () => {
    expect(decideSyncAction({ hasCache: true, state: stateOf(), serverVersion: versionOf(), now })).toEqual({
      action: "none",
    });
  });

  it("requests only links when only the links token changed", () => {
    expect(
      decideSyncAction({
        hasCache: true,
        state: stateOf(),
        serverVersion: versionOf({ tokens: tokens({ links: "2:changed" }) }),
        now,
      }),
    ).toEqual({ action: "delta", tables: ["links"] });
  });

  it("requests only small when the small token changed", () => {
    expect(
      decideSyncAction({
        hasCache: true,
        state: stateOf(),
        serverVersion: versionOf({ tokens: tokens({ small: "changed" }) }),
        now,
      }),
    ).toEqual({ action: "delta", tables: ["small"] });
  });

  it("requests every changed table in a stable order", () => {
    expect(
      decideSyncAction({
        hasCache: true,
        state: stateOf(),
        serverVersion: versionOf({
          tokens: tokens({ links: "x", domainFavicons: "y", small: "z" }),
        }),
        now,
      }),
    ).toEqual({ action: "delta", tables: ["links", "domainFavicons", "small"] });
  });
});

// ─── applyBucketedDelta ──────────────────────────────────────────────────────

type Row = { id: string; title?: string; visitCount?: number; linkId?: string; textContent?: string };
const idOf = (r: Row) => r.id;

describe("applyBucketedDelta", () => {
  const local: Row[] = [
    { id: "aa1", title: "one", visitCount: 1 },
    { id: "aa2", title: "two", visitCount: 2 },
    { id: "bb1", title: "three", visitCount: 3 },
  ];

  const ids = (rows: Row[]) => rows.map((r) => r.id).sort();

  it("bumps a visit count by replacing the whole changed bucket", () => {
    const out = applyBucketedDelta(
      local,
      { changed: { aa: { hash: "h", rows: [{ id: "aa1", visitCount: 9 }, { id: "aa2", visitCount: 2 }] } }, removed: [] },
      idOf,
    );
    expect(ids(out)).toEqual(["aa1", "aa2", "bb1"]);
    expect(out.find((r) => r.id === "aa1")?.visitCount).toBe(9);
    expect(out.find((r) => r.id === "bb1")?.title).toBe("three");
  });

  it("applies a rename inside its bucket", () => {
    const out = applyBucketedDelta(
      local,
      { changed: { aa: { hash: "h", rows: [{ id: "aa1", title: "renamed" }, { id: "aa2", title: "two" }] } }, removed: [] },
      idOf,
    );
    expect(out.find((r) => r.id === "aa1")?.title).toBe("renamed");
  });

  it("drops a deleted link when its bucket is re-sent", () => {
    const out = applyBucketedDelta(
      local,
      { changed: { aa: { hash: "h", rows: [{ id: "aa1", title: "one" }] } }, removed: [] },
      idOf,
    );
    expect(ids(out)).toEqual(["aa1", "bb1"]);
  });

  it("drops every row of a removed (now empty) bucket", () => {
    const out = applyBucketedDelta(local, { changed: {}, removed: ["bb"] }, idOf);
    expect(ids(out)).toEqual(["aa1", "aa2"]);
  });

  it("inserts a new link that lands in a brand-new bucket", () => {
    const out = applyBucketedDelta(
      local,
      { changed: { cc: { hash: "h", rows: [{ id: "cc9", title: "new" }] } }, removed: [] },
      idOf,
    );
    expect(ids(out)).toEqual(["aa1", "aa2", "bb1", "cc9"]);
  });

  it("re-points a link_facet (same bucket, changed linkId)", () => {
    const facets: Row[] = [
      { id: "cc1", linkId: "aa1", textContent: "old" },
      { id: "dd1", linkId: "aa2", textContent: "keep" },
    ];
    const out = applyBucketedDelta(
      facets,
      { changed: { cc: { hash: "h", rows: [{ id: "cc1", linkId: "bb9", textContent: "old" }] } }, removed: [] },
      idOf,
    );
    expect(out.find((r) => r.id === "cc1")?.linkId).toBe("bb9");
    expect(out.find((r) => r.id === "dd1")?.linkId).toBe("aa2");
  });

  it("deletes a link_facet via a removed bucket", () => {
    const facets: Row[] = [{ id: "cc1", linkId: "aa1" }];
    expect(applyBucketedDelta(facets, { changed: {}, removed: ["cc"] }, idOf)).toEqual([]);
  });

  it("adds a favicon metadata row keyed by domain", () => {
    const favicons = [{ domain: "aa.example", faviconSource: "default" }];
    const out = applyBucketedDelta(
      favicons,
      {
        changed: { bb: { hash: "h", rows: [{ domain: "bb.example", faviconSource: "custom" }] } },
        removed: [],
      },
      (r) => r.domain,
    );
    expect(out.map((r) => r.domain).sort()).toEqual(["aa.example", "bb.example"]);
  });

  it("handles a null/undefined delta as a no-op", () => {
    expect(applyBucketedDelta(local, undefined, idOf)).toEqual(local);
    expect(applyBucketedDelta(local, null, idOf)).toEqual(local);
  });

  it("does not mutate the input rows", () => {
    const frozen = local.map((r) => ({ ...r }));
    applyBucketedDelta(frozen, { changed: { aa: { hash: "h", rows: [{ id: "aa1", title: "mutated" }] } }, removed: ["bb"] }, idOf);
    expect(frozen).toEqual(local);
  });
});

// ─── applyDeltaResponse ──────────────────────────────────────────────────────

describe("applyDeltaResponse", () => {
  const makeSnapshot = () => ({
    links: [
      { id: "aa1", url: "https://a", title: "one", visitCount: 1, capturedAt: "2026-01-01T00:00:00.000Z" },
      { id: "bb1", url: "https://b", title: "two", visitCount: 2, capturedAt: "2026-01-01T00:00:00.000Z" },
    ],
    linkFacets: [{ id: "cc1", linkId: "aa1", facetDefinitionId: "f1", textContent: "t" }],
    domainFavicons: [{ domain: "a.example", faviconSource: "default", faviconData: null }],
    collections: [{ id: "col1", name: "Old" }],
    facets: [{ id: "f1", name: "tag", type: "tag", color: null }],
    settings: { id: "s1", theme: "glass-dark" },
  });

  const responseOf = (over: Partial<DeltaResponse> = {}): DeltaResponse => ({
    schema: DELTA_SCHEMA_VERSION,
    tokens: tokens({ links: "2:new", small: "e" }),
    ...over,
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("applies a visit bump and advances only the requested token", () => {
    vi.spyOn(Date, "now").mockReturnValue(5_000);
    const snapshot = makeSnapshot();
    const state = stateOf({ buckets: buckets({ links: { aa: "old", bb: "old" } }) });

    const out = applyDeltaResponse(snapshot, state, responseOf({
      links: { changed: { aa: { hash: "new", rows: [{ id: "aa1", visitCount: 9 }] } }, removed: [] },
    }));

    expect(out.snapshot.links).toEqual([{ id: "bb1", url: "https://b", title: "two", visitCount: 2, capturedAt: "2026-01-01T00:00:00.000Z" }, { id: "aa1", visitCount: 9 }]);
    expect(out.state.tokens.links).toBe("2:new");
    expect(out.state.buckets.links).toEqual({ aa: "new", bb: "old" });
    expect(out.state.syncedAt).toBe(5_000);
  });

  it("preserves the token of a table absent from the response", () => {
    const snapshot = makeSnapshot();
    const state = stateOf({ tokens: tokens({ small: "old-small" }) });
    const out = applyDeltaResponse(snapshot, state, responseOf({
      tokens: tokens({ links: "2:new", small: "new-small" }),
      links: { changed: { aa: { hash: "h", rows: [{ id: "aa1" }] } }, removed: [] },
    }));
    expect(out.state.tokens.links).toBe("2:new");
    // small was not requested, so we must not believe we already have it
    expect(out.state.tokens.small).toBe("old-small");
  });

  it("replaces collections, facets and settings wholesale on small", () => {
    const snapshot = makeSnapshot();
    const state = stateOf();
    const out = applyDeltaResponse(snapshot, state, responseOf({
      small: {
        collections: [{ id: "col2", name: "New" }],
        facets: [{ id: "f2", name: "other", type: "tag", color: null }],
        settings: { id: "s2", theme: "light" },
      },
    }));
    expect(out.snapshot.collections).toEqual([{ id: "col2", name: "New" }]);
    expect(out.snapshot.facets).toEqual([{ id: "f2", name: "other", type: "tag", color: null }]);
    expect(out.snapshot.settings).toEqual({ id: "s2", theme: "light" });
    expect(out.state.tokens.small).toBe("e");
  });

  it("removes a link via a removed bucket", () => {
    const out = applyDeltaResponse(makeSnapshot(), stateOf(), responseOf({
      links: { changed: {}, removed: ["bb"] },
    }));
    expect((out.snapshot.links as Array<{ id: string }>).map((l) => l.id)).toEqual(["aa1"]);
    expect(out.state.buckets.links).toEqual({});
  });

  it("never mutates the input snapshot or state", () => {
    const snapshot = makeSnapshot();
    const state = stateOf({ buckets: buckets({ links: { aa: "old" } }) });
    const snapshotBefore = JSON.parse(JSON.stringify(snapshot));
    const stateBefore = JSON.parse(JSON.stringify(state));

    applyDeltaResponse(snapshot, state, responseOf({
      links: { changed: { aa: { hash: "new", rows: [{ id: "aa1", visitCount: 9 }] } }, removed: [] },
      small: { collections: [], facets: [], settings: null },
    }));

    expect(snapshot).toEqual(snapshotBefore);
    expect(state).toEqual(stateBefore);
  });
});

// ─── buildDeltaRequest ───────────────────────────────────────────────────────

describe("buildDeltaRequest", () => {
  it("sends only the requested tables with copies of the stored bucket maps", () => {
    const state = stateOf({ buckets: buckets({ links: { aa: "h1" }, linkFacets: { cc: "h2" } }) });
    const request = buildDeltaRequest(state, ["links", "small"]);
    expect(request).toEqual({
      schema: DELTA_SCHEMA_VERSION,
      tables: { links: { buckets: { aa: "h1" } }, small: {} },
    });
    // must not alias the stored map
    request.tables.links!.buckets.aa = "mutated";
    expect(state.buckets.links.aa).toBe("h1");
  });
});

// ─── Round-trip: deltas vs. a fresh full preload (PGlite) ────────────────────

function mulberry32(seed: number) {
  return function next() {
    seed += 0x6d2b79f5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function sortedJson(rows: unknown[], idOf: (row: Record<string, unknown>) => string): string {
  const normalized = rows.map((r) => clone(r) as Record<string, unknown>);
  normalized.sort((a, b) => idOf(a).localeCompare(idOf(b)));
  return JSON.stringify(normalized);
}

const rowId = (table: SyncTableKey) => (row: Record<string, unknown>) => (table === "domainFavicons" ? String(row.domain) : String(row.id));

function ok<T>(outcome: { status: "ok"; body: T } | { status: "full-reload-required" }): T {
  if (outcome.status !== "ok") throw new Error("expected ok delta");
  return outcome.body;
}

describe("round-trip: client deltas deep-equal a fresh full preload", () => {
  let db: StarboardDb;

  beforeEach(async () => {
    const client = new PGlite();
    for (const stmt of bootstrapStatements) await client.exec(stmt);
    db = drizzle(client, { schema }) as unknown as StarboardDb;
  }, 60_000);

  it("stays reconciled across seeded random mutations", async () => {
    const USER = "u1";
    await db.insert(userSettings).values({ userId: USER, dashboards: [{ id: "home", name: "Home" }] }).onConflictDoNothing();

    const linkIds: string[] = [];
    for (let i = 0; i < 12; i++) {
      const id = `${(i % 8).toString(16)}${i.toString(16)}-seed-${i}`;
      linkIds.push(id);
      await db.insert(links).values({
        id,
        userId: USER,
        url: `https://seed.example/${i}`,
        title: `Seed ${i}`,
        source: "manual",
        capturedAt: new Date("2026-01-01T00:00:00Z"),
        visitCount: i,
      });
    }
    const facetIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      facetIds.push(`f${i}`);
      await db.insert(facetDefinitions).values({ id: `f${i}`, userId: USER, name: `facet-${i}`, type: "tag" });
    }
    for (let i = 0; i < 8; i++) {
      await db.insert(linkFacets).values({
        id: `d${i.toString(16)}-lf`,
        linkId: linkIds[i],
        facetDefinitionId: facetIds[i % 3],
        userId: USER,
        textContent: `t${i}`,
      });
    }
    const domains: string[] = [];
    for (let i = 0; i < 4; i++) {
      domains.push(`d${i}.example`);
      await db.insert(domainFavicons).values({ domain: `d${i}.example`, userId: USER, faviconSource: "default" });
    }

    // Seed the client from a full preload; the JSON round-trip mirrors the wire
    // (Date → ISO string) so the client snapshot is exactly what IndexedDB stores.
    const full = clone(await buildPreloadSnapshotFor(db, USER));
    let snapshot: Record<string, unknown> = {
      links: full.links,
      linkFacets: full.linkFacets,
      domainFavicons: full.domainFavicons,
      collections: full.collections,
      facets: full.facets,
      settings: full.settings,
    };
    let state: SyncState = {
      schema: full.sync.schema,
      tokens: full.sync.tokens,
      buckets: full.sync.buckets,
      syncedAt: Date.now(),
    };

    const rand = mulberry32(0xc0ffee);
    const pick = <T>(arr: T[]): T | undefined => (arr.length ? arr[Math.floor(rand() * arr.length)] : undefined);

    for (let step = 0; step < 40; step++) {
      const roll = rand();
      if (roll < 0.18) {
        const id = `zz${step.toString(16)}-ins`;
        linkIds.push(id);
        await db.insert(links).values({
          id,
          userId: USER,
          url: `https://new.example/${step}`,
          title: `New ${step}`,
          source: "manual",
          capturedAt: new Date("2026-02-01T00:00:00Z"),
        });
      } else if (roll < 0.36 && linkIds.length) {
        const id = pick(linkIds)!;
        await db.update(links).set({ title: `Renamed ${step}` }).where(eq(links.id, id));
      } else if (roll < 0.54 && linkIds.length) {
        const id = pick(linkIds)!;
        await db.update(links).set({ visitCount: sql`${links.visitCount} + 1`, lastVisitedAt: new Date("2026-03-01T00:00:00Z") }).where(eq(links.id, id));
      } else if (roll < 0.66 && linkIds.length) {
        const id = pick(linkIds)!;
        const idx = linkIds.indexOf(id);
        linkIds.splice(idx, 1);
        await db.delete(links).where(eq(links.id, id));
      } else if (roll < 0.76 && linkIds.length) {
        await db.insert(linkFacets).values({
          id: `n${step.toString(16)}-lf`,
          linkId: pick(linkIds)!,
          facetDefinitionId: facetIds[0],
          userId: USER,
          textContent: `new-${step}`,
        });
      } else if (roll < 0.86) {
        const rows = await db.select({ id: linkFacets.id }).from(linkFacets).where(eq(linkFacets.userId, USER));
        const id = pick(rows.map((r) => r.id));
        if (id) await db.update(linkFacets).set({ textContent: `edited-${step}` }).where(eq(linkFacets.id, id));
      } else if (roll < 0.94) {
        const domain = `new${step}.example`;
        domains.push(domain);
        await db.insert(domainFavicons).values({ domain, userId: USER, faviconSource: "custom" }).onConflictDoNothing();
      } else {
        await db.insert(smartCollections).values({ id: `col${step}`, userId: USER, name: `Col ${step}`, filterRules: {}, displaySettings: {} }).onConflictDoNothing();
      }

      const versions = await getPreloadTokens(db, USER);
      const tables: SyncTableKey[] = [];
      if (versions.links !== state.tokens.links) tables.push("links");
      if (versions.linkFacets !== state.tokens.linkFacets) tables.push("linkFacets");
      if (versions.domainFavicons !== state.tokens.domainFavicons) tables.push("domainFavicons");
      if (versions.small !== state.tokens.small) tables.push("small");
      if (tables.length === 0) continue;

      const delta = clone(ok(await buildPreloadDelta(db, USER, buildDeltaRequest(state, tables)))) as PreloadDeltaResponse;
      const applied = applyDeltaResponse(snapshot, state, delta as unknown as DeltaResponse);
      snapshot = applied.snapshot;
      state = applied.state;
    }

    const fresh = clone(await buildPreloadSnapshotFor(db, USER));
    for (const table of ["links", "linkFacets", "domainFavicons"] as const) {
      expect(sortedJson((snapshot[table] as unknown[]) ?? [], rowId(table))).toBe(
        sortedJson(fresh[table] as unknown[], rowId(table)),
      );
    }
    // `small` was applied wholesale from deltas too.
    expect(sortedJson((snapshot.collections as unknown[]) ?? [], (c) => String(c.id))).toBe(
      sortedJson(fresh.collections as unknown[], (c) => String(c.id)),
    );
    expect(sortedJson((snapshot.facets as unknown[]) ?? [], (f) => String(f.id))).toBe(
      sortedJson(fresh.facets as unknown[], (f) => String(f.id)),
    );
  });
});

describe("bucketOf", () => {
  it("mirrors the SQL left(id, 2)", () => {
    expect(bucketOf("aa1")).toBe("aa");
    expect(bucketOf("z")).toBe("z");
    expect(bucketOf("")).toBe("");
  });
});
