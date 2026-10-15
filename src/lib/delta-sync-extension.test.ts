import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { links } from "@/db/schema";
import { bootstrapStatements, type StarboardDb } from "@/lib/db";
import {
  DELTA_SCHEMA_VERSION,
  buildExtensionDelta,
  getExtensionLinkToken,
  getExtensionSyncMeta,
  getPreloadTokens,
  bucketOf,
} from "@/lib/delta-sync";
import { recordVisits, syncSnapshot, type ExtensionDevice } from "@/lib/extension-server";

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

const device = (userId: string): ExtensionDevice => ({ id: "dev-1", userId, name: "Chrome" });

function ok<T>(outcome: { status: "ok"; body: T } | { status: "full-reload-required" }): T {
  if (outcome.status !== "ok") throw new Error("expected ok delta");
  return outcome.body;
}

describe("extension link token", () => {
  it("stays stable when nothing changes and changes on insert, rename and delete", async () => {
    await addLink("u1", "aa1");
    const base = await getExtensionLinkToken(db, "u1");
    expect(await getExtensionLinkToken(db, "u1")).toBe(base);

    await addLink("u1", "bb2");
    const afterInsert = await getExtensionLinkToken(db, "u1");
    expect(afterInsert).not.toBe(base);

    await db.update(links).set({ title: "Renamed" }).where(eq(links.id, "aa1"));
    const afterRename = await getExtensionLinkToken(db, "u1");
    expect(afterRename).not.toBe(afterInsert);

    await db.delete(links).where(eq(links.id, "bb2"));
    expect(await getExtensionLinkToken(db, "u1")).not.toBe(afterRename);
  });

  it("does NOT change when only visits change, unlike the web links token", async () => {
    const link = await addLink("u1", "aa1");
    const extBefore = await getExtensionLinkToken(db, "u1");
    const webBefore = (await getPreloadTokens(db, "u1")).links;

    await recordVisits(db, "u1", [{ linkId: link.id, visitedAt: Date.parse("2026-05-01T00:00:00Z") }]);

    expect(await getExtensionLinkToken(db, "u1")).toBe(extBefore);
    expect((await getPreloadTokens(db, "u1")).links).not.toBe(webBefore);
  });

  it("isolates users", async () => {
    await addLink("u1", "aa1");
    await addLink("u2", "dd1");
    const t1 = await getExtensionLinkToken(db, "u1");
    expect(t1).not.toBe(await getExtensionLinkToken(db, "u2"));
    await addLink("u2", "cc3");
    expect(await getExtensionLinkToken(db, "u1")).toBe(t1);
  });
});

describe("extension delta", () => {
  it("returns changed buckets of SyncLinks and removed buckets", async () => {
    await addLink("u1", "aa1", { title: "A" });
    await addLink("u1", "aa2", { title: "B" });
    const meta = await getExtensionSyncMeta(db, "u1");

    await db.update(links).set({ title: "A2" }).where(eq(links.id, "aa1"));
    const moved = ok(await buildExtensionDelta(db, "u1", { schema: DELTA_SCHEMA_VERSION, buckets: meta.buckets }));
    expect(Object.keys(moved.changed)).toEqual(["aa"]);
    expect(moved.changed.aa.links.map((l) => l.id).sort()).toEqual(["aa1", "aa2"]);
    expect(moved.removed).toEqual([]);
    expect(moved.serverTime).toBeTypeOf("number");

    const client = { ...meta.buckets, aa: moved.changed.aa.hash };
    await db.delete(links).where(eq(links.id, "aa1"));
    await db.delete(links).where(eq(links.id, "aa2"));
    const emptied = ok(await buildExtensionDelta(db, "u1", { schema: DELTA_SCHEMA_VERSION, buckets: client }));
    expect(emptied.changed).toEqual({});
    expect(emptied.removed).toEqual(["aa"]);
  });

  it("sends everything when the client has no buckets and takes a full-reload on schema mismatch", async () => {
    await addLink("u1", "aa1");
    await addLink("u1", "bb2");

    const seeded = ok(await buildExtensionDelta(db, "u1", { schema: DELTA_SCHEMA_VERSION, buckets: {} }));
    const rows = Object.values(seeded.changed).flatMap((c) => c.links);
    expect(rows.map((l) => l.id).sort()).toEqual(["aa1", "bb2"]);
    expect(seeded.changed.aa.links[0]).toEqual({
      id: "aa1",
      url: "https://example.com/aa1",
      title: "Title aa1",
      updatedAt: Date.parse("2026-01-01T00:00:00Z"),
    });

    for (const body of [{ schema: 42, buckets: {} }, {}, null, { schema: 1, buckets: { aa: 3 } }]) {
      expect((await buildExtensionDelta(db, "u1", body)).status).toBe("full-reload-required");
    }
  });

  it("does not pull links for a visit-only change (no bucket hash moves)", async () => {
    const link = await addLink("u1", "aa1");
    const before = await getExtensionSyncMeta(db, "u1");
    await recordVisits(db, "u1", [{ linkId: link.id, visitedAt: Date.now() }]);
    const after = await getExtensionSyncMeta(db, "u1");
    expect(after.token).toBe(before.token);

    const out = ok(await buildExtensionDelta(db, "u1", { schema: DELTA_SCHEMA_VERSION, buckets: before.buckets }));
    expect(out.changed).toEqual({});
    expect(out.removed).toEqual([]);
  });
});

describe("syncSnapshot", () => {
  it("keeps the old fields and adds token + buckets", async () => {
    await addLink("u1", "aa1");
    const snap = await syncSnapshot(db, device("u1"));
    expect(Object.keys(snap).sort()).toEqual(["buckets", "links", "mappings", "serverTime", "token"].sort());
    expect(snap.links).toHaveLength(1);
    expect(snap.mappings).toEqual([]);
    expect(snap.token).toBe(await getExtensionLinkToken(db, "u1"));
    expect(snap.buckets[bucketOf("aa1")]).toBeTruthy();
    expect(snap.links[0]).toEqual({ id: "aa1", url: "https://example.com/aa1", title: "Title aa1", updatedAt: Date.parse("2026-01-01T00:00:00Z") });
  });
});

describe("extension metadata helpers", () => {
  it("getExtensionSyncMeta matches the head token", async () => {
    await addLink("u1", "aa1");
    const meta = await getExtensionSyncMeta(db, "u1");
    expect(meta.token).toBe(await getExtensionLinkToken(db, "u1"));
  });

  it("web link visit bump does not leak into the extension bucket map", async () => {
    const link = await addLink("u1", "aa1");
    const before = await getExtensionSyncMeta(db, "u1");
    await db.update(links).set({ visitCount: sql`${links.visitCount} + 1` }).where(eq(links.id, link.id));
    const after = await getExtensionSyncMeta(db, "u1");
    expect(after.buckets).toEqual(before.buckets);
  });
});
