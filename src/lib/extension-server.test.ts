import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { links } from "@/db/schema";
import { bootstrapStatements, type StarboardDb } from "@/lib/db";
import {
  applyBookmarkChanges, approvePairing, authenticateDevice, claimPairing, describeBookmarkChangeError, hashSecret, listDevices,
  recordMappings, recordVisits, revokeDevice, startPairing, syncSnapshot, type ExtensionDevice,
} from "@/lib/extension-server";

let db: StarboardDb;

beforeEach(async () => {
  const client = new PGlite();
  for (const stmt of bootstrapStatements) await client.exec(stmt);
  db = drizzle(client, { schema }) as unknown as StarboardDb;
}, 60_000);

async function pairDevice(userId = "user-1"): Promise<{ token: string; device: ExtensionDevice }> {
  const p = await startPairing(db, "Chrome on Linux");
  expect(await approvePairing(db, userId, p.userCode.toLowerCase().replace("-", " "))).toBe("Chrome on Linux");
  const claim = await claimPairing(db, p.deviceCode);
  if (claim.status !== "ok") throw new Error("claim failed");
  const device = await authenticateDevice(db, `Bearer ${claim.token}`);
  return { token: claim.token, device: device! };
}

const addLink = async (userId: string, url: string, title = url, at = new Date("2026-01-01")) =>
  (await db.insert(links).values({ userId, url, title, source: "import_starmarks", capturedAt: at }).returning())[0];

describe("pairing + device tokens", () => {
  it("issues a token only after approval, exactly once, and stores only hashes", async () => {
    const p = await startPairing(db, "Chrome");
    expect(await claimPairing(db, p.deviceCode)).toEqual({ status: "pending" });
    expect(await approvePairing(db, "user-1", p.userCode)).toBe("Chrome");
    expect(await approvePairing(db, "user-2", p.userCode)).toBeNull();

    const claim = await claimPairing(db, p.deviceCode);
    expect(claim.status).toBe("ok");
    expect(await claimPairing(db, p.deviceCode)).toEqual({ status: "expired" });

    const [row] = await db.select().from(schema.extensionDevices);
    if (claim.status !== "ok") throw new Error();
    expect(row.tokenHash).toBe(hashSecret(claim.token));
    expect(JSON.stringify(row)).not.toContain(claim.token);
    const [pairing] = await db.select().from(schema.extensionPairings);
    expect(JSON.stringify(pairing)).not.toContain(p.deviceCode);
  });

  it("rejects expired codes", async () => {
    const p = await startPairing(db, "Chrome", new Date(Date.now() - 11 * 60_000));
    expect(await approvePairing(db, "user-1", p.userCode)).toBeNull();
    expect(await claimPairing(db, p.deviceCode)).toEqual({ status: "expired" });
  });

  it("authenticates bearer tokens until revoked", async () => {
    const { token, device } = await pairDevice();
    expect(device.userId).toBe("user-1");
    expect(await authenticateDevice(db, "Bearer sbx_wrongwrongwrongwrongwrong")).toBeNull();
    expect(await authenticateDevice(db, token)).toBeNull();
    expect(await listDevices(db, "user-1")).toHaveLength(1);
    expect(await revokeDevice(db, "user-2", device.id)).toBe(false);
    expect(await revokeDevice(db, "user-1", device.id)).toBe(true);
    expect(await authenticateDevice(db, `Bearer ${token}`)).toBeNull();
    expect(await listDevices(db, "user-1")).toHaveLength(0);
  });
});

describe("visits", () => {
  it("increments only the device owner's links and keeps the latest timestamp", async () => {
    const mine = await addLink("user-1", "https://github.com");
    const theirs = await addLink("user-2", "https://github.com");
    const t1 = Date.parse("2026-10-01T10:00:00Z");
    const t2 = Date.parse("2026-10-02T10:00:00Z");
    const updated = await recordVisits(db, "user-1", [
      { linkId: mine.id, visitedAt: t2 },
      { linkId: mine.id, visitedAt: t1 },
      { linkId: theirs.id, visitedAt: t1 },
    ]);
    expect(updated).toBe(1);
    const [m] = await db.select().from(links).where(eq(links.id, mine.id));
    const [o] = await db.select().from(links).where(eq(links.id, theirs.id));
    expect(m.visitCount).toBe(2);
    expect(m.lastVisitedAt?.getTime()).toBe(t2);
    expect(o.visitCount).toBe(0);
  });
});

describe("describeBookmarkChangeError", () => {
  it("logs only the underlying Postgres error, never the drizzle message or URL", () => {
    const url = "https://example.com/secret/private-page";
    const wrapper = new Error(`Failed query: INSERT ... VALUES ($1, $2, ...)
params: [${url}, ...]`);
    const pg = Object.assign(new Error("index row size 2800 exceeds btree maximum, 2704 for index \"links_url_idx\""), { code: "54000" });
    Object.defineProperty(wrapper, "cause", { value: pg });

    const msg = describeBookmarkChangeError(wrapper);
    expect(msg).toContain("index row size 2800");
    expect(msg).toContain("54000");
    expect(msg).not.toContain(url);
    expect(msg).not.toContain("Failed query");
  });

  it("falls back to a generic message when there is no underlying error", () => {
    const wrapper = new Error(`Failed query: ... params: https://example.com/secret ...`);
    expect(describeBookmarkChangeError(wrapper)).toBe("unknown error");
  });

  it("drops the code when the underlying error has none", () => {
    const wrapper = new Error("Failed query: ...");
    Object.defineProperty(wrapper, "cause", { value: new Error("connection refused") });
    expect(describeBookmarkChangeError(wrapper)).toBe("connection refused");
  });
});

describe("bookmark sync", () => {
  it("initial import dedupes against existing (Starmarks) links and within the batch", async () => {
    const existing = await addLink("user-1", "https://www.github.com/", "GitHub (starmarks)");
    const { device } = await pairDevice();
    const now = Date.now();
    const results = await applyBookmarkChanges(db, device, [
      { op: "upsert", browserId: "10", url: "https://github.com", title: "GitHub", changedAt: now },
      { op: "upsert", browserId: "11", url: "https://vercel.com/docs", title: "Docs", changedAt: now },
      { op: "upsert", browserId: "12", url: "https://vercel.com/docs/?utm_source=x", title: "Docs again", changedAt: now },
      { op: "upsert", browserId: "13", url: "chrome://settings", title: "Settings", changedAt: now },
    ]);
    expect(results.map((r) => r.status)).toEqual(["mapped", "created", "mapped", "skipped"]);
    expect(results[0].link?.id).toBe(existing.id);
    expect(results[2].link?.id).toBe(results[1].link?.id);

    const all = await db.select().from(links).where(eq(links.userId, "user-1"));
    expect(all).toHaveLength(2);
    expect(all.find((l) => l.id === existing.id)?.title).toBe("GitHub (starmarks)");
    expect(all.find((l) => l.url === "https://vercel.com/docs")?.source).toBe("extension");

    const snap = await syncSnapshot(db, device);
    expect(snap.links).toHaveLength(2);
    expect(snap.mappings.map((m) => m.browserId).sort()).toEqual(["10", "11", "12"]);
  });

  it("last writer wins for renames, URL edits and deletes", async () => {
    const { device } = await pairDevice();
    const [created] = await applyBookmarkChanges(db, device, [
      { op: "upsert", browserId: "20", url: "https://a.com", title: "A", changedAt: Date.parse("2026-05-01") },
    ]);
    const id = created.link!.id;

    await db.update(links).set({ title: "Edited in Starboard", lastModifiedAt: new Date("2026-06-01") }).where(eq(links.id, id));
    const [stale] = await applyBookmarkChanges(db, device, [
      { op: "upsert", browserId: "20", url: "https://a.com", title: "Older browser rename", changedAt: Date.parse("2026-05-15") },
    ]);
    expect(stale.status).toBe("stale");
    expect(stale.link?.title).toBe("Edited in Starboard");

    const [renamed] = await applyBookmarkChanges(db, device, [
      { op: "upsert", browserId: "20", url: "https://a.com/new", title: "Newer", changedAt: Date.parse("2026-07-01") },
    ]);
    expect(renamed.status).toBe("updated");
    expect(renamed.link).toMatchObject({ id, url: "https://a.com/new", title: "Newer", updatedAt: Date.parse("2026-07-01") });

    const [staleDelete] = await applyBookmarkChanges(db, device, [{ op: "delete", browserId: "20", changedAt: Date.parse("2026-06-15") }]);
    expect(staleDelete.status).toBe("stale");
    expect(await db.select().from(links).where(eq(links.id, id))).toHaveLength(1);

    await recordMappings(db, device, [{ browserId: "20", linkId: id }]);
    const [deleted] = await applyBookmarkChanges(db, device, [{ op: "delete", browserId: "20", changedAt: Date.parse("2026-08-01") }]);
    expect(deleted.status).toBe("deleted");
    expect(await db.select().from(links).where(eq(links.id, id))).toHaveLength(0);
  });

  it("only records mappings for the device owner's links", async () => {
    const mine = await addLink("user-1", "https://mine.com");
    const theirs = await addLink("user-2", "https://theirs.com");
    const { device } = await pairDevice();
    expect(await recordMappings(db, device, [{ browserId: "1", linkId: mine.id }, { browserId: "2", linkId: theirs.id }])).toBe(1);
  });

  it("keeps devices isolated from each other's mappings", async () => {
    const a = await pairDevice();
    const b = await pairDevice();
    await applyBookmarkChanges(db, a.device, [{ op: "upsert", browserId: "1", url: "https://x.com", title: "X", changedAt: Date.now() }]);
    expect((await syncSnapshot(db, b.device)).mappings).toEqual([]);
    expect((await syncSnapshot(db, b.device)).links).toHaveLength(1);
  });

  it("skips an oversize URL while the rest of the batch is still created/mapped", async () => {
    const { device } = await pairDevice();
    const now = Date.now();
    const huge = `https://draw.io/#${"R".repeat(2800)}`;
    const results = await applyBookmarkChanges(db, device, [
      { op: "upsert", browserId: "30", url: "https://a.com", title: "A", changedAt: now },
      { op: "upsert", browserId: "31", url: huge, title: "Huge", changedAt: now },
      { op: "upsert", browserId: "32", url: "https://b.com", title: "B", changedAt: now },
    ]);
    expect(results.map((r) => r.status)).toEqual(["created", "skipped", "created"]);
    const snap = await syncSnapshot(db, device);
    expect(snap.mappings.map((m) => m.browserId).sort()).toEqual(["30", "32"]);
    expect(snap.links).toHaveLength(2);
    expect(snap.links.some((l) => l.url === huge)).toBe(false);
  });
});
