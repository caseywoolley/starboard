import { createHash, randomBytes, randomInt } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { bookmarkMappings, extensionDevices, extensionPairings, links } from "@/db/schema";
import type { StarboardDb } from "@/lib/db";
import { normalizeUrl } from "@/lib/normalize-url";
import { computeExtensionMeta, extensionLinkRowShape, linkVersion, toSyncLink, READ_TX, type SyncLink } from "@/lib/delta-sync";

export type { SyncLink };

export const PAIRING_TTL_MS = 10 * 60_000;
export const MAX_BATCH = 500;
/** Longest bookmark URL the server stores; mirrored in extension/lib/sync-core.js
 *  (same name) — keep the two identical. Longer URLs (huge draw.io fragments
 *  and the like) would exceed Postgres' btree index row size and fail the whole
 *  batch, so they are skipped instead. */
export const MAX_URL_LENGTH = 2000;
const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ23456789";

export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
const randomSecret = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;

function userCode(): string {
  const pick = () => Array.from({ length: 4 }, () => USER_CODE_ALPHABET[randomInt(USER_CODE_ALPHABET.length)]).join("");
  return `${pick()}-${pick()}`;
}

export const normalizeUserCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");

export async function startPairing(database: StarboardDb, deviceName: string, now = new Date()) {
  const deviceCode = randomSecret("sbd");
  const code = userCode();
  const expiresAt = new Date(now.getTime() + PAIRING_TTL_MS);
  await database.insert(extensionPairings).values({
    deviceCodeHash: hashSecret(deviceCode),
    userCode: code,
    deviceName: deviceName.trim().slice(0, 80) || "Browser",
    expiresAt,
  });
  return { deviceCode, userCode: code, expiresAt: expiresAt.toISOString() };
}

/** Binds a pending pairing to the signed-in user. Returns the device name, or null. */
export async function approvePairing(database: StarboardDb, userId: string, code: string, now = new Date()) {
  const [row] = await database
    .update(extensionPairings)
    .set({ userId, approvedAt: now })
    .where(and(
      eq(extensionPairings.userCode, normalizeUserCode(code)),
      isNull(extensionPairings.approvedAt),
      isNull(extensionPairings.consumedAt),
      gt(extensionPairings.expiresAt, now),
    ))
    .returning({ deviceName: extensionPairings.deviceName });
  return row?.deviceName ?? null;
}

export type ClaimResult =
  | { status: "pending" }
  | { status: "expired" }
  | { status: "ok"; token: string; deviceId: string; deviceName: string };

/** Exchanges an approved device code for a bearer token, exactly once. */
export async function claimPairing(database: StarboardDb, deviceCode: string, now = new Date()): Promise<ClaimResult> {
  const hash = hashSecret(deviceCode);
  const [pairing] = await database.select().from(extensionPairings).where(eq(extensionPairings.deviceCodeHash, hash));
  if (!pairing || pairing.consumedAt || pairing.expiresAt <= now) return { status: "expired" };
  if (!pairing.approvedAt || !pairing.userId) return { status: "pending" };

  const [consumed] = await database
    .update(extensionPairings)
    .set({ consumedAt: now })
    .where(and(eq(extensionPairings.id, pairing.id), isNull(extensionPairings.consumedAt)))
    .returning({ id: extensionPairings.id });
  if (!consumed) return { status: "expired" };

  const token = randomSecret("sbx");
  const [device] = await database
    .insert(extensionDevices)
    .values({ userId: pairing.userId, name: pairing.deviceName, tokenHash: hashSecret(token) })
    .returning({ id: extensionDevices.id });
  return { status: "ok", token, deviceId: device.id, deviceName: pairing.deviceName };
}

export interface ExtensionDevice { id: string; userId: string; name: string }

export async function authenticateDevice(database: StarboardDb, authorization: string | null, now = new Date()): Promise<ExtensionDevice | null> {
  const match = authorization?.match(/^Bearer\s+(sbx_[A-Za-z0-9_-]{20,})$/);
  if (!match) return null;
  const [device] = await database
    .update(extensionDevices)
    .set({ lastUsedAt: now })
    .where(and(eq(extensionDevices.tokenHash, hashSecret(match[1])), isNull(extensionDevices.revokedAt)))
    .returning({ id: extensionDevices.id, userId: extensionDevices.userId, name: extensionDevices.name });
  return device ?? null;
}

export async function listDevices(database: StarboardDb, userId: string) {
  return database
    .select({ id: extensionDevices.id, name: extensionDevices.name, createdAt: extensionDevices.createdAt, lastUsedAt: extensionDevices.lastUsedAt })
    .from(extensionDevices)
    .where(and(eq(extensionDevices.userId, userId), isNull(extensionDevices.revokedAt)))
    .orderBy(desc(extensionDevices.createdAt));
}

export async function revokeDevice(database: StarboardDb, userId: string, deviceId: string, now = new Date()) {
  const rows = await database
    .update(extensionDevices)
    .set({ revokedAt: now })
    .where(and(eq(extensionDevices.id, deviceId), eq(extensionDevices.userId, userId), isNull(extensionDevices.revokedAt)))
    .returning({ id: extensionDevices.id });
  if (rows.length) await database.delete(bookmarkMappings).where(eq(bookmarkMappings.deviceId, deviceId));
  return rows.length > 0;
}

// ─── Visits ──────────────────────────────────────────────────────────────────

export interface VisitInput { linkId: string; visitedAt: number }

/** The extension reports link ids it matched locally, never raw URLs, so
 *  nothing about browsing outside Starboard leaves the browser. */
export async function recordVisits(database: StarboardDb, userId: string, visits: VisitInput[], now = Date.now()) {
  const byLink = new Map<string, { count: number; last: number }>();
  for (const v of visits.slice(0, MAX_BATCH)) {
    if (typeof v?.linkId !== "string" || !Number.isFinite(v.visitedAt)) continue;
    const at = Math.min(v.visitedAt, now);
    const agg = byLink.get(v.linkId) ?? { count: 0, last: 0 };
    agg.count++;
    agg.last = Math.max(agg.last, at);
    byLink.set(v.linkId, agg);
  }
  let updated = 0;
  for (const [linkId, { count, last }] of byLink) {
    const rows = await database
      .update(links)
      .set({
        visitCount: sql`${links.visitCount} + ${count}`,
        lastVisitedAt: sql`GREATEST(COALESCE(${links.lastVisitedAt}, to_timestamp(0)), ${new Date(last).toISOString()}::timestamptz)`,
      })
      .where(and(eq(links.id, linkId), eq(links.userId, userId)))
      .returning({ id: links.id });
    updated += rows.length;
  }
  return updated;
}

// ─── Bookmark sync ───────────────────────────────────────────────────────────

export async function syncSnapshot(database: StarboardDb, device: ExtensionDevice) {
  return database.transaction(
    async (tx) => {
      const t = tx as unknown as StarboardDb;
      const [rows, mappings, meta] = await Promise.all([
        t
          .select(extensionLinkRowShape)
          .from(links)
          .where(eq(links.userId, device.userId)),
        t
          .select({ browserId: bookmarkMappings.browserId, linkId: bookmarkMappings.linkId })
          .from(bookmarkMappings)
          .where(eq(bookmarkMappings.deviceId, device.id)),
        computeExtensionMeta(t, device.userId),
      ]);
      return {
        links: rows.map(toSyncLink),
        mappings,
        serverTime: Date.now(),
        token: meta.token,
        buckets: meta.buckets,
      };
    },
    READ_TX,
  );
}

export type BookmarkChange =
  | { op: "upsert"; browserId: string; url: string; title: string; changedAt: number }
  | { op: "delete"; browserId: string; changedAt: number };

export type ChangeStatus = "created" | "mapped" | "updated" | "unchanged" | "deleted" | "stale" | "skipped";

export interface ChangeResult { browserId: string; status: ChangeStatus; link?: SyncLink }

/** Extracts a URL-free description from a DB error: drizzle wraps the failure in
 *  a `DrizzleQueryError` whose `message` embeds the full SQL params (including
 *  bookmark URLs). Log only the underlying Postgres error (`e.cause`) and its
 *  `code`, never the wrapper message. */
export function describeBookmarkChangeError(e: unknown): string {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : null;
  if (!cause) return "unknown error";
  const code = (cause as { code?: unknown }).code;
  return code ? `${cause.message} (code: ${code})` : cause.message;
}

/**
 * Applies browser-side bookmark changes with last-writer-wins: a change only
 * overwrites (or deletes) a link when its `changedAt` is at least the link's
 * last modification. Unmapped bookmarks are deduped against existing links by
 * normalized URL, so a bookmark already brought in by the Starmarks import (or
 * another device) is mapped to that link instead of creating a duplicate.
 */
export async function applyBookmarkChanges(database: StarboardDb, device: ExtensionDevice, changes: BookmarkChange[]): Promise<ChangeResult[]> {
  const batch = changes.slice(0, MAX_BATCH);
  const userLinks = await database
    .select({ id: links.id, url: links.url, title: links.title, lastModifiedAt: links.lastModifiedAt, capturedAt: links.capturedAt })
    .from(links)
    .where(eq(links.userId, device.userId));
  type Row = (typeof userLinks)[number];
  const byId = new Map<string, Row>(userLinks.map((l) => [l.id, l]));
  const byNorm = new Map<string, Row>();
  for (const l of userLinks) {
    const n = normalizeUrl(l.url);
    if (n && !byNorm.has(n)) byNorm.set(n, l);
  }

  const browserIds = [...new Set(batch.map((c) => c.browserId))];
  const mapped = new Map<string, string>();
  if (browserIds.length) {
    const rows = await database
      .select({ browserId: bookmarkMappings.browserId, linkId: bookmarkMappings.linkId })
      .from(bookmarkMappings)
      .where(and(eq(bookmarkMappings.deviceId, device.id), inArray(bookmarkMappings.browserId, browserIds)));
    for (const r of rows) mapped.set(r.browserId, r.linkId);
  }

  const setMapping = async (browserId: string, linkId: string) => {
    mapped.set(browserId, linkId);
    await database
      .insert(bookmarkMappings)
      .values({ deviceId: device.id, browserId, userId: device.userId, linkId })
      .onConflictDoUpdate({ target: [bookmarkMappings.deviceId, bookmarkMappings.browserId], set: { linkId, syncedAt: new Date() } });
  };
  const dropMapping = async (browserId: string) => {
    mapped.delete(browserId);
    await database.delete(bookmarkMappings).where(and(eq(bookmarkMappings.deviceId, device.id), eq(bookmarkMappings.browserId, browserId)));
  };
  const out = (l: Row): SyncLink => ({ id: l.id, url: l.url, title: l.title, updatedAt: linkVersion(l) });
  const results: ChangeResult[] = [];

  for (const change of batch) {
    const { browserId } = change;
    // One failing change must never fail the whole batch: skip it and keep the
    // rest, logging the message without the URL.
    try {
      if (typeof browserId !== "string" || !Number.isFinite(change.changedAt)) continue;
      if (change.op === "upsert" && (change.url?.length ?? 0) > MAX_URL_LENGTH) {
        results.push({ browserId, status: "skipped" });
        continue;
      }
      const current = mapped.has(browserId) ? byId.get(mapped.get(browserId)!) : undefined;

      if (change.op === "delete") {
        await dropMapping(browserId);
        if (!current) { results.push({ browserId, status: "skipped" }); continue; }
        if (change.changedAt < linkVersion(current)) { results.push({ browserId, status: "stale", link: out(current) }); continue; }
        await database.delete(links).where(and(eq(links.id, current.id), eq(links.userId, device.userId)));
        byId.delete(current.id);
        const n = normalizeUrl(current.url);
        if (n && byNorm.get(n)?.id === current.id) byNorm.delete(n);
        results.push({ browserId, status: "deleted" });
        continue;
      }

      const norm = normalizeUrl(change.url ?? "");
      if (!norm) { results.push({ browserId, status: "skipped" }); continue; }
      const title = (change.title ?? "").trim().slice(0, 500) || change.url;
      const twin = byNorm.get(norm);

      if (current) {
        if (change.changedAt < linkVersion(current)) { results.push({ browserId, status: "stale", link: out(current) }); continue; }
        if (twin && twin.id !== current.id) {
          await setMapping(browserId, twin.id);
          results.push({ browserId, status: "mapped", link: out(twin) });
          continue;
        }
        if (current.url === change.url && current.title === title) { results.push({ browserId, status: "unchanged", link: out(current) }); continue; }
        const [row] = await database
          .update(links)
          .set({ url: change.url, title, lastModifiedAt: new Date(change.changedAt) })
          .where(and(eq(links.id, current.id), eq(links.userId, device.userId)))
          .returning({ id: links.id, url: links.url, title: links.title, lastModifiedAt: links.lastModifiedAt, capturedAt: links.capturedAt });
        const oldNorm = normalizeUrl(current.url);
        if (oldNorm && byNorm.get(oldNorm)?.id === current.id) byNorm.delete(oldNorm);
        byId.set(row.id, row);
        byNorm.set(norm, row);
        results.push({ browserId, status: "updated", link: out(row) });
        continue;
      }

      if (twin) {
        await setMapping(browserId, twin.id);
        results.push({ browserId, status: "mapped", link: out(twin) });
        continue;
      }
      const [row] = await database
        .insert(links)
        .values({ userId: device.userId, url: change.url, title, source: "extension", capturedAt: new Date(change.changedAt) })
        .onConflictDoNothing({ target: [links.userId, links.url] })
        .returning({ id: links.id, url: links.url, title: links.title, lastModifiedAt: links.lastModifiedAt, capturedAt: links.capturedAt });
      if (!row) { results.push({ browserId, status: "skipped" }); continue; }
      byId.set(row.id, row);
      byNorm.set(norm, row);
      await setMapping(browserId, row.id);
      results.push({ browserId, status: "created", link: out(row) });
    } catch (e) {
      console.error("bookmark change skipped:", describeBookmarkChangeError(e));
      results.push({ browserId, status: "skipped" });
    }
  }
  return results;
}

/** Records the browser ids the extension created for server-side links. */
export async function recordMappings(database: StarboardDb, device: ExtensionDevice, pairs: Array<{ browserId: string; linkId: string }>) {
  const valid = pairs.slice(0, MAX_BATCH).filter((p) => typeof p?.browserId === "string" && typeof p?.linkId === "string");
  if (!valid.length) return 0;
  const owned = await database
    .select({ id: links.id })
    .from(links)
    .where(and(eq(links.userId, device.userId), inArray(links.id, [...new Set(valid.map((p) => p.linkId))])));
  const ok = new Set(owned.map((r) => r.id));
  const rows = valid.filter((p) => ok.has(p.linkId));
  for (const p of rows) {
    await database
      .insert(bookmarkMappings)
      .values({ deviceId: device.id, browserId: p.browserId, userId: device.userId, linkId: p.linkId })
      .onConflictDoUpdate({ target: [bookmarkMappings.deviceId, bookmarkMappings.browserId], set: { linkId: p.linkId, syncedAt: new Date() } });
  }
  return rows.length;
}
