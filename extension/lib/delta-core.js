// Pure delta-sync state for the link set, kept free of chrome.* so it can be
// unit tested (src/lib/extension-delta-core.test.ts). It mirrors the server
// protocol in src/lib/delta-sync.ts and the routes under
// src/app/api/ext/sync/{head,delta}. It has no imports on purpose.

/**
 * Protocol version. Must match DELTA_SCHEMA_VERSION in src/lib/delta-sync.ts:
 * a stored state with a different value is discarded and re-seeded from a full
 * pull (the server answers 409 `full-reload-required` to a mismatched delta).
 */
export const DELTA_SCHEMA_VERSION = 1;

/** Re-seed from a full snapshot once the stored state is this old. */
export const MAX_STATE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * @typedef {{ id: string, url: string, title: string, updatedAt: number }} SyncLink
 * @typedef {{ schema: number, token: string | null, buckets: Record<string, string>,
 *             byBucket: Record<string, SyncLink[]>, syncedAt: number }} LinkSync
 */

/** First two Unicode code points of an id — mirror of the server's `bucketOf`. */
export function bucketOf(id) {
  return Array.from(String(id)).slice(0, 2).join("");
}

/** A fresh, empty delta state. `syncedAt: 0` makes it always eligible for a full pull. */
export function emptyLinkSync() {
  return { schema: DELTA_SCHEMA_VERSION, token: null, buckets: {}, byBucket: {}, syncedAt: 0 };
}

/** Keeps only the fields the extension uses, so stored state stays small. */
function toSyncLink(l) {
  if (!l || typeof l.id !== "string") return null;
  return { id: l.id, url: l.url, title: l.title, updatedAt: l.updatedAt };
}

/** Groups links into their first-two-code-point buckets. */
function groupByBucket(links) {
  /** @type {Record<string, SyncLink[]>} */
  const byBucket = {};
  for (const l of links) {
    const link = toSyncLink(l);
    if (!link) continue;
    (byBucket[bucketOf(link.id)] ??= []).push(link);
  }
  return byBucket;
}

/**
 * Seeds delta state from the full `GET /api/ext/sync` response.
 *
 * Returns `null` when the response has no `token`/`buckets` (or no `links`), so
 * the caller keeps its old behavior and pulls the full snapshot every time. A
 * new extension stores the returned state and only pulls what changed next.
 *
 * @param {unknown} json @param {number} [now]
 * @returns {LinkSync | null}
 */
export function seedFromFull(json, now = Date.now()) {
  if (!json || typeof json !== "object") return null;
  const { token, buckets, links } = /** @type {{ token?: unknown, buckets?: unknown, links?: unknown }} */ (json);
  if (typeof token !== "string") return null;
  if (!buckets || typeof buckets !== "object" || Array.isArray(buckets)) return null;
  if (!Array.isArray(links)) return null;
  /** @type {Record<string, string>} */
  const bucketHashes = {};
  for (const [bucket, hash] of Object.entries(buckets)) {
    if (typeof hash === "string") bucketHashes[bucket] = hash;
  }
  return {
    schema: DELTA_SCHEMA_VERSION,
    token,
    buckets: bucketHashes,
    byBucket: groupByBucket(links),
    syncedAt: now,
  };
}

/**
 * Applies a `POST /api/ext/sync/delta` response to a state, immutably.
 *
 * Every changed bucket REPLACES all of its links with the returned rows (so a
 * rename, URL change or delete inside the bucket is picked up); every removed
 * bucket is dropped entirely (its last link was deleted).
 *
 * @param {LinkSync | null} state @param {unknown} delta @param {number} [now]
 * @returns {LinkSync}
 */
export function applyDelta(state, delta, now = Date.now()) {
  const base = state ?? emptyLinkSync();
  const d = /** @type {{ token?: unknown, changed?: unknown, removed?: unknown }} */ (delta ?? {});
  /** @type {Record<string, string>} */
  const buckets = { ...base.buckets };
  /** @type {Record<string, SyncLink[]>} */
  const byBucket = { ...base.byBucket };

  const changed = d.changed && typeof d.changed === "object" && !Array.isArray(d.changed)
    ? /** @type {Record<string, { hash?: unknown, links?: unknown }>} */ (d.changed)
    : {};
  for (const [bucket, entry] of Object.entries(changed)) {
    if (!entry || !Array.isArray(entry.links)) continue;
    if (typeof entry.hash === "string") buckets[bucket] = entry.hash;
    byBucket[bucket] = /** @type {SyncLink[]} */ (entry.links.map(toSyncLink).filter(Boolean));
  }
  if (Array.isArray(d.removed)) {
    for (const bucket of d.removed) {
      if (typeof bucket !== "string") continue;
      delete buckets[bucket];
      delete byBucket[bucket];
    }
  }

  return {
    schema: DELTA_SCHEMA_VERSION,
    token: typeof d.token === "string" ? d.token : base.token,
    buckets,
    byBucket,
    syncedAt: now,
  };
}

/**
 * Flattens a state back into the full link list `planPull` expects.
 *
 * @param {LinkSync | null} state
 * @returns {SyncLink[]}
 */
export function flattenLinks(state) {
  if (!state || !state.byBucket) return [];
  /** @type {SyncLink[]} */
  const out = [];
  for (const bucket of Object.keys(state.byBucket).sort()) {
    const list = state.byBucket[bucket];
    if (Array.isArray(list)) out.push(...list);
  }
  return out;
}

/**
 * Whether the next pull must fetch the full snapshot instead of a delta:
 * no stored state, a state written by an older protocol version, a state older
 * than `maxAgeMs` (default one week), or no usable state while the local
 * bookmark map is empty.
 *
 * @param {{ state?: LinkSync | null, now?: number, maxAgeMs?: number, mapSize?: number }} input
 */
export function shouldFullPull({ state, now = Date.now(), maxAgeMs = MAX_STATE_AGE_MS, mapSize = 0 } = {}) {
  if (!state) return true;
  if (state.schema !== DELTA_SCHEMA_VERSION) return true;
  if (!Number.isFinite(state.syncedAt) || now - state.syncedAt > maxAgeMs) return true;
  // Nothing to diff against and nothing mapped in the browser: re-seed.
  if (mapSize === 0 && !state.token) return true;
  return false;
}
