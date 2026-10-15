import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { domainFavicons, facetDefinitions, linkFacets, links, smartCollections, userSettings } from "@/db/schema";
import { bootstrapStatements, type StarboardDb } from "@/lib/db";
import {
  DELTA_SCHEMA_VERSION,
  buildPreloadDelta,
  bucketOf,
  getPreloadTokens,
  rowsOf,
  type BucketHashes,
  type PreloadDeltaResponse,
  type Tokens,
} from "@/lib/delta-sync";
import { buildPreloadSnapshotFor } from "@/lib/preload-snapshot";

let db: StarboardDb;

beforeEach(async () => {
  const client = new PGlite();
  for (const stmt of bootstrapStatements) await client.exec(stmt);
  db = drizzle(client, { schema }) as unknown as StarboardDb;
}, 60_000);

const addLink = (userId: string, id: string, overrides: Partial<typeof links.$inferInsert> = {}) =>
  db
    .insert(links)
    .values({ id, userId, url: `https://example.com/${id}`, title: `Title ${id}`, source: "manual", capturedAt: new Date("2026-01-01T00:00:00Z"), ...overrides })
    .returning()
    .then((rows) => rows[0]);

const ensureSettings = (userId: string) =>
  db.insert(userSettings).values({ userId, dashboards: [{ id: "home", name: "Home" }] }).onConflictDoNothing();

const ensureFacet = (userId: string, id: string, name = id) =>
  db.insert(facetDefinitions).values({ id, userId, name: `${name}-${id}`, type: "tag" }).onConflictDoNothing();

async function bulkInsertLinks(userId: string, count: number): Promise<string[]> {
  const ids: string[] = [];
  const rows: Array<typeof links.$inferInsert> = [];
  for (let i = 0; i < count; i++) {
    const bucket = (i % 256).toString(16).padStart(2, "0");
    const id = `${bucket}-${i.toString().padStart(5, "0")}`;
    ids.push(id);
    rows.push({
      id,
      userId,
      url: `https://site.example/${i}`,
      title: `Link number ${i}`,
      source: "manual",
      capturedAt: new Date("2026-01-01T00:00:00Z"),
      visitCount: i % 7,
    });
  }
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(links).values(rows.slice(i, i + 500));
  }
  return ids;
}

function ok<T>(outcome: { status: "ok"; body: T } | { status: "full-reload-required" }): T {
  if (outcome.status !== "ok") throw new Error("expected ok delta");
  return outcome.body;
}

describe("preload tokens", () => {
  it("stays stable when nothing changes", async () => {
    await addLink("u1", "aa1");
    await ensureSettings("u1");
    expect(await getPreloadTokens(db, "u1")).toEqual(await getPreloadTokens(db, "u1"));
  });

  it("gives deterministic tokens for a user with no rows", async () => {
    const tokens = await getPreloadTokens(db, "ghost");
    expect(tokens.links).toBe("0:d41d8cd98f00b204");
    expect(tokens.linkFacets).toBe("0:d41d8cd98f00b204");
    expect(tokens.domainFavicons).toBe("0:d41d8cd98f00b204");
    expect(tokens).toEqual(await getPreloadTokens(db, "ghost"));
  });

  it("changes on insert, rename, visit-count bump and delete", async () => {
    await addLink("u1", "aa1");
    const base = await getPreloadTokens(db, "u1");

    await addLink("u1", "bb2");
    const afterInsert = await getPreloadTokens(db, "u1");
    expect(afterInsert.links).not.toBe(base.links);

    await db.update(links).set({ title: "Renamed" }).where(eq(links.id, "aa1"));
    const afterRename = await getPreloadTokens(db, "u1");
    expect(afterRename.links).not.toBe(afterInsert.links);

    await db.update(links).set({ visitCount: sql`${links.visitCount} + 1`, lastVisitedAt: new Date() }).where(eq(links.id, "aa1"));
    const afterVisit = await getPreloadTokens(db, "u1");
    expect(afterVisit.links).not.toBe(afterRename.links);

    await db.delete(links).where(eq(links.id, "bb2"));
    expect((await getPreloadTokens(db, "u1")).links).not.toBe(afterVisit.links);
  });

  it("isolates users from each other", async () => {
    await addLink("u1", "aa1");
    await addLink("u2", "dd1");
    const first = await getPreloadTokens(db, "u1");
    expect(first.links).not.toBe((await getPreloadTokens(db, "u2")).links);

    await addLink("u2", "cc3");
    expect((await getPreloadTokens(db, "u1")).links).toBe(first.links);
    expect((await getPreloadTokens(db, "u2")).links).not.toBe((await getPreloadTokens(db, "u1")).links);
  });

  it("changes the small token when a collection changes but not the links token", async () => {
    await ensureSettings("u1");
    const before = await getPreloadTokens(db, "u1");
    await db.insert(smartCollections).values({ id: "col1", userId: "u1", name: "Collection", filterRules: {} });
    const after = await getPreloadTokens(db, "u1");
    expect(after.small).not.toBe(before.small);
    expect(after.links).toBe(before.links);

    const body = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { small: {} } }));
    expect(body.small?.collections.map((c) => c.id)).toEqual(["col1"]);
  });
});

describe("preload delta", () => {
  it("returns only the changed bucket after a single visit bump and stays tiny", async () => {
    const ids = await bulkInsertLinks("u1", 2000);
    await ensureSettings("u1");
    const full = await buildPreloadSnapshotFor(db, "u1");
    const target = ids[123];

    await db.update(links).set({ visitCount: sql`${links.visitCount} + 1`, lastVisitedAt: new Date() }).where(eq(links.id, target));

    const body = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { links: { buckets: full.sync.buckets.links } } }));
    expect(Object.keys(body.links!.changed)).toEqual([bucketOf(target)]);
    expect(body.links!.removed).toEqual([]);

    const fullBytes = JSON.stringify(full).length;
    const deltaBytes = JSON.stringify(body).length;
    expect(deltaBytes).toBeLessThan(fullBytes * 0.05);
  });

  it("returns the changed bucket without a deleted link, then lists the empty bucket as removed", async () => {
    await addLink("u1", "aa1");
    await addLink("u1", "aa2");
    await ensureSettings("u1");
    const full = await buildPreloadSnapshotFor(db, "u1");
    const client: BucketHashes = full.sync.buckets.links;

    await db.delete(links).where(eq(links.id, "aa1"));
    const first = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { links: { buckets: client } } }));
    expect(Object.keys(first.links!.changed)).toEqual(["aa"]);
    expect(first.links!.changed.aa.rows.map((r) => r.id)).toEqual(["aa2"]);

    const client2: BucketHashes = { ...client, aa: first.links!.changed.aa.hash };
    await db.delete(links).where(eq(links.id, "aa2"));
    const second = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { links: { buckets: client2 } } }));
    expect(second.links!.changed).toEqual({});
    expect(second.links!.removed).toEqual(["aa"]);
  });

  it("sends a rename inside its bucket", async () => {
    await addLink("u1", "aa1", { title: "Before" });
    await ensureSettings("u1");
    const full = await buildPreloadSnapshotFor(db, "u1");
    await db.update(links).set({ title: "After" }).where(eq(links.id, "aa1"));

    const body = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { links: { buckets: full.sync.buckets.links } } }));
    expect(body.links!.changed.aa.rows[0]).toMatchObject({ id: "aa1", title: "After" });
  });

  it("tracks link_facet moves and text edits", async () => {
    await addLink("u1", "aa1");
    await addLink("u1", "aa2");
    await ensureFacet("u1", "fa1");
    await db.insert(linkFacets).values({ id: "cc1", linkId: "aa1", facetDefinitionId: "fa1", userId: "u1", textContent: "old" });

    const full = await buildPreloadSnapshotFor(db, "u1");
    const client: BucketHashes = full.sync.buckets.linkFacets;
    expect(client.cc).toBeTruthy();

    await db.update(linkFacets).set({ linkId: "aa2" }).where(eq(linkFacets.id, "cc1"));
    const moved = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { linkFacets: { buckets: client } } }));
    expect(moved.linkFacets!.changed.cc.rows[0]).toMatchObject({ id: "cc1", linkId: "aa2", textContent: "old" });

    const client2: BucketHashes = { ...client, cc: moved.linkFacets!.changed.cc.hash };
    await db.update(linkFacets).set({ textContent: "new" }).where(eq(linkFacets.id, "cc1"));
    const edited = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { linkFacets: { buckets: client2 } } }));
    expect(edited.linkFacets!.changed.cc.rows[0]).toMatchObject({ id: "cc1", textContent: "new" });
  });

  it("returns every bucket (full data) when the client sends empty or missing buckets", async () => {
    await addLink("u1", "aa1");
    await addLink("u1", "bb2");
    await addLink("u2", "cc3");

    const empty = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { links: { buckets: {} } } }));
    expect(Object.keys(empty.links!.changed).sort()).toEqual(["aa", "bb"]);
    expect(empty.links!.removed).toEqual([]);

    const missing = ok(await buildPreloadDelta(db, "u1", { schema: 1, tables: { links: {} } }));
    const rows = Object.values(missing.links!.changed).flatMap((c) => c.rows);
    expect(rows.map((r) => r.id).sort()).toEqual(["aa1", "bb2"]);
  });

  it("asks for a full reload on schema mismatch or malformed bodies", async () => {
    for (const body of [
      { schema: 999, tables: {} },
      { schema: 1 },
      null,
      "nope",
      { schema: 1, tables: { links: { buckets: { aa: 5 } } } },
    ]) {
      expect((await buildPreloadDelta(db, "u1", body)).status).toBe("full-reload-required");
    }
  });

  it("keeps delta row shapes identical to the preload snapshot rows", async () => {
    await addLink("u1", "aa1");
    await ensureFacet("u1", "fa1");
    await db.insert(linkFacets).values({ id: "cc1", linkId: "aa1", facetDefinitionId: "fa1", userId: "u1", textContent: "x" });
    await db.insert(domainFavicons).values({ domain: "example.com", userId: "u1" });

    const full = await buildPreloadSnapshotFor(db, "u1");
    const body = ok(
      await buildPreloadDelta(db, "u1", {
        schema: 1,
        tables: { links: { buckets: {} }, linkFacets: { buckets: {} }, domainFavicons: { buckets: {} } },
      }),
    );
    const firstKeys = (m: Record<string, { rows: object[] }>) => Object.keys(Object.values(m)[0].rows[0]);
    expect(firstKeys(body.links!.changed).sort()).toEqual(Object.keys(full.links[0] as object).sort());
    expect(firstKeys(body.linkFacets!.changed).sort()).toEqual(Object.keys(full.linkFacets[0] as object).sort());
    expect(firstKeys(body.domainFavicons!.changed).sort()).toEqual(Object.keys(full.domainFavicons[0] as object).sort());
  });
});

// ─── Randomized, deterministic reconciliation ────────────────────────────────

function mulberry32(seed: number) {
  return function next() {
    seed += 0x6d2b79f5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type TableKey = "links" | "linkFacets" | "domainFavicons";
const TABLES: TableKey[] = ["links", "linkFacets", "domainFavicons"];

const rowIdOf = (table: TableKey, row: Record<string, unknown>): string =>
  table === "domainFavicons" ? String(row.domain) : String(row.id);

interface ClientState {
  tokens: Tokens;
  buckets: Record<TableKey, BucketHashes>;
  rows: Record<TableKey, Map<string, Record<string, unknown>>>;
}

function applyDelta(state: ClientState, body: PreloadDeltaResponse) {
  state.tokens = body.tokens;
  for (const table of TABLES) {
    const delta = body[table];
    if (!delta) continue;
    for (const [bucket, entry] of Object.entries(delta.changed)) {
      for (const [key, row] of state.rows[table]) {
        if (bucketOf(rowIdOf(table, row)) === bucket) state.rows[table].delete(key);
      }
      for (const row of entry.rows as unknown as Record<string, unknown>[]) {
        state.rows[table].set(rowIdOf(table, row), row);
      }
      state.buckets[table][bucket] = entry.hash;
    }
    for (const bucket of delta.removed) {
      for (const [key, row] of state.rows[table]) {
        if (bucketOf(rowIdOf(table, row)) === bucket) state.rows[table].delete(key);
      }
      delete state.buckets[table][bucket];
    }
  }
}

function sortedRowsJson(table: TableKey, rows: Record<string, unknown>[]): string {
  const normalized = rows.map((r) => JSON.parse(JSON.stringify(r)) as Record<string, unknown>);
  normalized.sort((a, b) => rowIdOf(table, a).localeCompare(rowIdOf(table, b)));
  return JSON.stringify(normalized);
}

describe("randomized delta reconciliation", () => {
  it("applying deltas after random mutations matches a fresh full read", async () => {
    const rand = mulberry32(0xc0ffee);
    for (let i = 0; i < 3; i++) await ensureFacet("u1", `f${i}`);

    const linkIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const id = `${(i % 16).toString(16)}${i.toString(16)}-seed-${i}`;
      await addLink("u1", id);
      linkIds.push(id);
    }
    const facetIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const fid = `d${i.toString(16).padStart(4, "0")}-lf`;
      await db.insert(linkFacets).values({ id: fid, linkId: linkIds[i], facetDefinitionId: `f${i % 3}`, userId: "u1", textContent: `t${i}` });
      facetIds.push(fid);
    }
    const faviconDomains: string[] = [];
    for (let i = 0; i < 5; i++) {
      const domain = `d${i}.example`;
      await db.insert(domainFavicons).values({ domain, userId: "u1" });
      faviconDomains.push(domain);
    }
    await ensureSettings("u1");

    const seed = ok(
      await buildPreloadDelta(db, "u1", {
        schema: 1,
        tables: { links: { buckets: {} }, linkFacets: { buckets: {} }, domainFavicons: { buckets: {} } },
      }),
    );
    const state: ClientState = {
      tokens: seed.tokens,
      buckets: { links: {}, linkFacets: {}, domainFavicons: {} },
      rows: { links: new Map(), linkFacets: new Map(), domainFavicons: new Map() },
    };
    applyDelta(state, seed);

    for (let step = 0; step < 40; step++) {
      const roll = rand();
      if (roll < 0.3 || linkIds.length === 0) {
        const id = `zz${step.toString(16)}-ins-${step}`;
        await addLink("u1", id, { title: `Inserted ${step}` });
        linkIds.push(id);
      } else if (roll < 0.55) {
        const id = linkIds[Math.floor(rand() * linkIds.length)];
        await db.update(links).set({ title: `Renamed ${step}-${id}` }).where(eq(links.id, id));
      } else if (roll < 0.72) {
        const idx = Math.floor(rand() * linkIds.length);
        const [id] = linkIds.splice(idx, 1);
        await db.delete(links).where(eq(links.id, id));
      } else if (roll < 0.86) {
        const id = linkIds[Math.floor(rand() * linkIds.length)];
        await db.update(links).set({ visitCount: sql`${links.visitCount} + 1`, lastVisitedAt: new Date() }).where(eq(links.id, id));
      } else if (roll < 0.94 && facetIds.length) {
        const fid = facetIds[Math.floor(rand() * facetIds.length)];
        await db.update(linkFacets).set({ textContent: `edited-${step}` }).where(eq(linkFacets.id, fid));
      } else {
        const domain = `new${step}.example`;
        await db.insert(domainFavicons).values({ domain, userId: "u1" }).onConflictDoNothing();
        faviconDomains.push(domain);
      }

      const versions = await getPreloadTokens(db, "u1");
      const tables: Record<string, unknown> = {};
      if (versions.links !== state.tokens.links) tables.links = { buckets: state.buckets.links };
      if (versions.linkFacets !== state.tokens.linkFacets) tables.linkFacets = { buckets: state.buckets.linkFacets };
      if (versions.domainFavicons !== state.tokens.domainFavicons) tables.domainFavicons = { buckets: state.buckets.domainFavicons };
      if (Object.keys(tables).length) {
        applyDelta(state, ok(await buildPreloadDelta(db, "u1", { schema: DELTA_SCHEMA_VERSION, tables })));
      }
    }

    const full = ok(
      await buildPreloadDelta(db, "u1", {
        schema: 1,
        tables: { links: { buckets: {} }, linkFacets: { buckets: {} }, domainFavicons: { buckets: {} } },
      }),
    );
    for (const table of TABLES) {
      const expected = Object.values(full[table]!.changed).flatMap((c) => c.rows as unknown as Record<string, unknown>[]);
      const actual = [...state.rows[table].values()];
      expect(sortedRowsJson(table, actual)).toBe(sortedRowsJson(table, expected));
    }
  });
});

describe("rowsOf normalizes driver result shapes", () => {
  it("accepts both an array (postgres-js) and { rows } (PGlite)", () => {
    expect(rowsOf<number>([1, 2])).toEqual([1, 2]);
    expect(rowsOf<number>({ rows: [3, 4] })).toEqual([3, 4]);
    expect(rowsOf<number>(null)).toEqual([]);
  });
});
