import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { links } from "@/db/schema";
import { bootstrapStatements, type StarboardDb } from "@/lib/db";
import { DELTA_SCHEMA_VERSION, buildExtensionDelta, bucketOf as serverBucketOf, getExtensionLinkToken, type ExtensionDeltaResponse } from "@/lib/delta-sync";
import { syncSnapshot, type ExtensionDevice } from "@/lib/extension-server";
import { planPull } from "../../extension/lib/sync-core.js";
import {
  DELTA_SCHEMA_VERSION as CORE_SCHEMA_VERSION,
  MAX_STATE_AGE_MS,
  applyDelta,
  bucketOf,
  emptyLinkSync,
  flattenLinks,
  seedFromFull,
  shouldFullPull,
} from "../../extension/lib/delta-core.js";

// Types for the JS module are loose (it is plain JS); these describe the shapes
// we exercise so the assertions stay readable.
interface CoreSyncLink {
  id: string;
  url: string;
  title: string;
  updatedAt: number;
}
interface CoreState {
  schema: number;
  token: string | null;
  buckets: Record<string, string>;
  byBucket: Record<string, CoreSyncLink[]>;
  syncedAt: number;
}

const sl = (id: string, url = `https://e.com/${id}`, title = `T ${id}`, updatedAt = 1): CoreSyncLink => ({ id, url, title, updatedAt });

/** Order-independent identity for a link list. */
const setOf = (ls: CoreSyncLink[]) => new Set(ls.map((l) => `${l.id}\u0000${l.url}\u0000${l.title}\u0000${l.updatedAt}`));

describe("delta-core bucketOf", () => {
  it("uses the first two Unicode code points, like the server", () => {
    for (const id of ["", "a", "ab", "abc", "😀x", "😀xy", "00000000-0000"]) {
      expect(bucketOf(id)).toBe(serverBucketOf(id));
    }
    expect(bucketOf("")).toBe("");
    expect(bucketOf("a")).toBe("a");
    expect(bucketOf("abc")).toBe("ab");
    expect(bucketOf("😀x")).toBe("😀x");
    expect(bucketOf("😀xy")).toBe("😀x");
  });
});

describe("delta-core emptyLinkSync", () => {
  it("starts with no token, no buckets and a fresh object each call", () => {
    const a = emptyLinkSync() as CoreState;
    expect(a).toEqual({ schema: CORE_SCHEMA_VERSION, token: null, buckets: {}, byBucket: {}, syncedAt: 0 });
    expect(emptyLinkSync()).not.toBe(a);
    expect(flattenLinks(a)).toEqual([]);
  });
});

describe("delta-core seedFromFull", () => {
  const full = {
    links: [sl("aa1"), sl("aa2"), sl("bb1")],
    mappings: [],
    serverTime: 5,
    token: "3:abc",
    buckets: { aa: "h1", bb: "h2" },
  };

  it("returns null for a server that does not send token/buckets/links", () => {
    // Old server: full snapshot only.
    expect(seedFromFull({ links: [sl("aa1")], mappings: [], serverTime: 1 })).toBeNull();
    // Malformed / unreadable responses.
    expect(seedFromFull(null)).toBeNull();
    expect(seedFromFull({})).toBeNull();
    expect(seedFromFull({ token: "1:a", links: [] })).toBeNull();
    expect(seedFromFull({ token: "1:a", buckets: {}, links: undefined })).toBeNull();
    expect(seedFromFull({ buckets: {}, links: [] })).toBeNull();
  });

  it("builds a state from a full snapshot", () => {
    const state = seedFromFull(full, 12345) as CoreState;
    expect(state.schema).toBe(CORE_SCHEMA_VERSION);
    expect(state.token).toBe("3:abc");
    expect(state.buckets).toEqual({ aa: "h1", bb: "h2" });
    expect(state.syncedAt).toBe(12345);
    expect(Object.keys(state.byBucket).sort()).toEqual(["aa", "bb"]);
    expect(state.byBucket.aa.map((l) => l.id).sort()).toEqual(["aa1", "aa2"]);
    expect(setOf(flattenLinks(state))).toEqual(setOf(full.links));
  });

  it("does not alias the response and keeps only the fields the extension uses", () => {
    const json = { links: [{ ...sl("aa1"), extra: "drop me" }], token: "1:a", buckets: { aa: "h" } };
    const state = seedFromFull(json, 1) as CoreState;
    expect(state.byBucket.aa[0]).toEqual(sl("aa1"));
    state.buckets.aa = "mutated";
    state.byBucket.aa.push(sl("zz9"));
    expect(json.buckets.aa).toBe("h");
    expect(json.links).toHaveLength(1);
  });
});

describe("delta-core applyDelta", () => {
  const seed = seedFromFull(
    { links: [sl("aa1", "https://a", "A"), sl("aa2", "https://b", "B"), sl("bb1", "https://c", "C")], token: "3:a", buckets: { aa: "h1", bb: "h2" } },
    100,
  ) as CoreState;

  const linkById = (state: CoreState, id: string) => flattenLinks(state).find((l) => l.id === id);

  it("replaces a whole bucket on a rename and keeps other buckets by reference", () => {
    const delta = {
      schema: 1,
      token: "3:b",
      changed: { aa: { hash: "h3", links: [sl("aa1", "https://a", "A renamed"), sl("aa2", "https://b", "B")] } },
      removed: [],
      serverTime: 1,
    };
    const next = applyDelta(seed, delta, 200) as CoreState;
    expect(linkById(next, "aa1")!.title).toBe("A renamed");
    expect(next.token).toBe("3:b");
    expect(next.buckets).toEqual({ aa: "h3", bb: "h2" });
    expect(next.syncedAt).toBe(200);
    expect(next.byBucket.bb).toBe(seed.byBucket.bb); // untouched bucket reused
  });

  it("replaces a bucket on a URL change", () => {
    const next = applyDelta(seed, {
      schema: 1,
      token: "3:c",
      changed: { bb: { hash: "h4", links: [sl("bb1", "https://c-new", "C")] } },
      removed: [],
    }) as CoreState;
    expect(linkById(next, "bb1")!.url).toBe("https://c-new");
    expect(next.buckets.bb).toBe("h4");
  });

  it("drops a link when its bucket is replaced without it (delete inside a bucket)", () => {
    const next = applyDelta(seed, {
      schema: 1,
      token: "2:d",
      changed: { aa: { hash: "h5", links: [sl("aa2", "https://b", "B")] } },
      removed: [],
    }) as CoreState;
    expect(linkById(next, "aa1")).toBeUndefined();
    expect(linkById(next, "aa2")).toBeDefined();
  });

  it("removes an emptied bucket entirely", () => {
    const next = applyDelta(seed, { schema: 1, token: "1:e", changed: {}, removed: ["aa"] }) as CoreState;
    expect(next.buckets).toEqual({ bb: "h2" });
    expect(next.byBucket.aa).toBeUndefined();
    expect(setOf(flattenLinks(next))).toEqual(setOf([sl("bb1", "https://c", "C")]));
  });

  it("adds a new link in a brand-new bucket", () => {
    const next = applyDelta(seed, {
      schema: 1,
      token: "4:f",
      changed: { cc: { hash: "h6", links: [sl("cc9", "https://d", "D")] } },
      removed: [],
    }) as CoreState;
    expect(next.buckets.cc).toBe("h6");
    expect(linkById(next, "cc9")).toEqual(sl("cc9", "https://d", "D"));
  });

  it("is immutable: the input state and delta are untouched", () => {
    const before = JSON.stringify(seed);
    const delta = { schema: 1, token: "9:z", changed: { aa: { hash: "hz", links: [sl("aa9")] } }, removed: ["bb"] };
    const deltaBefore = JSON.stringify(delta);
    const next = applyDelta(seed, delta, 999) as CoreState;
    expect(JSON.stringify(seed)).toBe(before);
    expect(JSON.stringify(delta)).toBe(deltaBefore);
    expect(next).not.toBe(seed);
    expect(seed.byBucket.aa.map((l) => l.id).sort()).toEqual(["aa1", "aa2"]);
  });

  it("tolerates a missing/null state and empty deltas", () => {
    const fromEmpty = applyDelta(null, { schema: 1, token: "0:x", changed: {}, removed: [] }, 5) as CoreState;
    expect(fromEmpty.token).toBe("0:x");
    expect(flattenLinks(fromEmpty)).toEqual([]);
    const unchanged = applyDelta(seed, { schema: 1, token: "3:a", changed: {}, removed: [] }, 6) as CoreState;
    expect(setOf(flattenLinks(unchanged))).toEqual(setOf(flattenLinks(seed)));
  });
});

describe("delta-core flattenLinks", () => {
  it("returns every link and is empty for no state", () => {
    expect(flattenLinks(null)).toEqual([]);
    expect(flattenLinks(emptyLinkSync())).toEqual([]);
    const state = seedFromFull({ links: [sl("aa1"), sl("bb1")], token: "2:a", buckets: { aa: "h1", bb: "h2" } }) as CoreState;
    expect(setOf(flattenLinks(state))).toEqual(setOf([sl("aa1"), sl("bb1")]));
  });
});

describe("delta-core shouldFullPull", () => {
  const state = seedFromFull({ links: [sl("aa1")], token: "1:a", buckets: { aa: "h1" } }, 1_000) as CoreState;

  it("pulls fully with no state (and with an empty map and no state)", () => {
    expect(shouldFullPull({ state: null })).toBe(true);
    expect(shouldFullPull({ state: null, mapSize: 0 })).toBe(true);
    expect(shouldFullPull({ state: undefined, mapSize: 3 })).toBe(true);
  });

  it("pulls fully on a schema mismatch", () => {
    expect(shouldFullPull({ state: { ...state, schema: CORE_SCHEMA_VERSION + 1 }, now: 1_000, mapSize: 9 })).toBe(true);
  });

  it("pulls fully once the state is older than maxAgeMs", () => {
    expect(shouldFullPull({ state, now: state.syncedAt + MAX_STATE_AGE_MS, mapSize: 9 })).toBe(false);
    expect(shouldFullPull({ state, now: state.syncedAt + MAX_STATE_AGE_MS + 1, mapSize: 9 })).toBe(true);
    expect(shouldFullPull({ state, now: state.syncedAt + 501, maxAgeMs: 500, mapSize: 9 })).toBe(true);
  });

  it("pulls fully for an empty state with no bookmarks, but not once seeded", () => {
    expect(shouldFullPull({ state: emptyLinkSync(), now: 0, mapSize: 0 })).toBe(true);
    expect(shouldFullPull({ state, now: state.syncedAt, mapSize: 0 })).toBe(false);
    expect(shouldFullPull({ state, now: state.syncedAt, mapSize: 12 })).toBe(false);
  });
});

// ─── End-to-end against the Phase A server helpers (PGlite) ──────────────────

let db: StarboardDb;

const device = (userId: string): ExtensionDevice => ({ id: "dev-1", userId, name: "Chrome" });

const addLink = (userId: string, id: string) =>
  db
    .insert(links)
    .values({ id, userId, url: `https://example.com/${id}`, title: `Title ${id}`, source: "manual", capturedAt: new Date("2026-01-01T00:00:00Z") })
    .returning()
    .then((rows) => rows[0]);

async function addLinkRows(userId: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += 500) {
    await db.insert(links).values(
      ids.slice(i, i + 500).map((id) => ({ id, userId, url: `https://example.com/${id}`, title: `Title ${id}`, source: "manual" as const, capturedAt: new Date("2026-01-01T00:00:00Z") })),
    );
  }
}

function ok(outcome: { status: "ok"; body: ExtensionDeltaResponse } | { status: "full-reload-required" }): ExtensionDeltaResponse {
  if (outcome.status !== "ok") throw new Error("expected ok delta");
  return outcome.body;
}

/** Deterministic PRNG so a failing round is reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("extension delta sync end-to-end", () => {
  beforeEach(async () => {
    const client = new PGlite();
    for (const stmt of bootstrapStatements) await client.exec(stmt);
    db = drizzle(client, { schema }) as unknown as StarboardDb;
  }, 60_000);

  it("keeps the delta-merged links equal to a fresh full snapshot over random mutations", async () => {
    const userId = "u1";
    const rnd = mulberry32(20261015);
    const pick = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
    let counter = 0;
    // Ids spread over 256 buckets (first two hex chars), like real uuid-ish ids.
    const newId = () => {
      const prefix = (counter % 256).toString(16).padStart(2, "0");
      counter += 1;
      return `${prefix}${(counter * 2654435761 % 0xffffff).toString(16).padStart(6, "0")}`;
    };
    let live: string[] = [];
    for (let i = 0; i < 24; i++) live.push(newId());
    await addLinkRows(userId, live);

    const seedSnap = await syncSnapshot(db, device(userId));
    let state = seedFromFull(seedSnap) as CoreState;
    expect(state).not.toBeNull();
    expect(state.token).toBe(seedSnap.token);
    expect(setOf(flattenLinks(state))).toEqual(setOf(seedSnap.links));

    for (let round = 0; round < 12; round++) {
      const before = await getExtensionLinkToken(db, userId);
      // The head token is stable while nothing changes.
      expect(await getExtensionLinkToken(db, userId)).toBe(before);
      const mutations: string[] = [];
      const count = 1 + Math.floor(rnd() * 3);
      for (let m = 0; m < count; m++) {
        const kind = Math.floor(rnd() * 4);
        if (kind === 0) {
          const id = newId();
          await addLink(userId, id);
          live.push(id);
          mutations.push(`insert ${id}`);
        } else if (kind === 1 && live.length) {
          const id = pick(live);
          await db.update(links).set({ title: `Renamed ${round}-${m}` }).where(eq(links.id, id));
          mutations.push(`rename ${id}`);
        } else if (kind === 2 && live.length) {
          const id = pick(live);
          await db.update(links).set({ url: `https://changed.example/${round}-${m}` }).where(eq(links.id, id));
          mutations.push(`url ${id}`);
        } else if (live.length) {
          const id = pick(live);
          await db.delete(links).where(eq(links.id, id));
          live = live.filter((x) => x !== id);
          mutations.push(`delete ${id}`);
        }
      }

      // Head token moves iff the data changed.
      const after = await getExtensionLinkToken(db, userId);
      expect(mutations.length).toBeGreaterThan(0);
      expect(after).not.toBe(before);

      // A visit-count bump never moves the extension token.
      if (live.length) {
        await db.update(links).set({ visitCount: sql`${links.visitCount} + 1` }).where(eq(links.id, pick(live)));
        expect(await getExtensionLinkToken(db, userId)).toBe(after);
      }

      const freshSnap = await syncSnapshot(db, device(userId));
      expect(freshSnap.token).toBe(after);

      const delta = ok(await buildExtensionDelta(db, userId, { schema: DELTA_SCHEMA_VERSION, buckets: state.buckets }));
      expect(delta.token).toBe(after);
      state = applyDelta(state, delta) as CoreState;
      expect(state.token).toBe(after);
      expect(setOf(flattenLinks(state))).toEqual(setOf(freshSnap.links));
    }
  }, 60_000);

  it("planPull gives the same plan from delta-merged links as from a full snapshot", async () => {
    const userId = "u1";
    await addLinkRows(userId, ["aa1", "aa2", "bb1", "cc3"]);
    const snap = await syncSnapshot(db, device(userId));
    let state = seedFromFull(snap) as CoreState;

    await db.update(links).set({ title: "A2" }).where(eq(links.id, "aa1"));
    await db.delete(links).where(eq(links.id, "bb1"));
    await addLink(userId, "dd9");
    state = applyDelta(state, ok(await buildExtensionDelta(db, userId, { schema: DELTA_SCHEMA_VERSION, buckets: state.buckets }))) as CoreState;

    const full = (await syncSnapshot(db, device(userId))).links;
    const map = {
      b1: { linkId: "aa1", url: "https://example.com/aa1", title: "Old", syncedAt: Date.parse("2026-01-01T00:00:00Z") },
      b2: { linkId: "gone", url: "https://gone.example/", title: "Gone", syncedAt: 0 },
    };
    const opts = { map, pending: new Set<string>(), mirror: true };

    const fromFull = planPull({ links: full, ...opts });
    const fromDelta = planPull({ links: flattenLinks(state), ...opts });

    expect(fromDelta.update).toEqual(fromFull.update);
    expect(fromDelta.remove).toEqual(fromFull.remove);
    expect(fromDelta.touch).toEqual(fromFull.touch);
    expect(fromDelta.create.map((l) => l.id).sort()).toEqual(fromFull.create.map((l) => l.id).sort());
    expect(fromDelta.create.length).toBeGreaterThan(0);
  }, 60_000);

  it("a one-change delta is a tiny fraction of the full snapshot", async () => {
    const userId = "u1";
    const ids: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const prefix = (i % 256).toString(16).padStart(2, "0");
      ids.push(`${prefix}${i.toString(16).padStart(6, "0")}`);
    }
    await addLinkRows(userId, ids);

    const snap = await syncSnapshot(db, device(userId));
    const state = seedFromFull(snap) as CoreState;
    expect(flattenLinks(state)).toHaveLength(2000);

    await db.update(links).set({ title: "Renamed" }).where(eq(links.id, ids[0]));
    const delta = ok(await buildExtensionDelta(db, userId, { schema: DELTA_SCHEMA_VERSION, buckets: state.buckets }));

    const fullBytes = JSON.stringify(snap).length;
    const deltaBytes = JSON.stringify(delta).length;
    expect(Object.keys(delta.changed)).toHaveLength(1);
    expect(deltaBytes).toBeLessThan(0.03 * fullBytes);
  }, 120_000);
});
