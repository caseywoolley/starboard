/**
 * Client-side half of the bucketed fingerprint diff protocol.
 *
 * Pure and dependency-free (no React, no server modules) so it can be unit
 * tested directly and safely bundled into the browser. The server counterpart
 * lives in `@/lib/delta-sync`; this module only mirrors the wire shapes and the
 * reconciliation rules (see spec-common.md).
 *
 * The client keeps a small `SyncState` (the last server tokens + per-bucket
 * hashes) alongside the cached snapshot. On boot / refresh it asks the tiny
 * `GET /api/preload/version` probe whether anything changed and, when it did,
 * downloads only the changed buckets from `POST /api/preload/delta`.
 */

export const DELTA_SCHEMA_VERSION = 1;

/** A cached sync state older than this must be re-seeded with a full preload. */
export const FULL_RELOAD_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** First two Unicode code points of an id — mirror of SQL `left(id, 2)`. */
export function bucketOf(id: string): string {
  return Array.from(id).slice(0, 2).join("");
}

export type BucketedTableKey = "links" | "linkFacets" | "domainFavicons";
export type SyncTableKey = BucketedTableKey | "small";

export type SyncTokens = {
  links: string;
  linkFacets: string;
  domainFavicons: string;
  small: string;
};

export type BucketHashes = Record<string, string>;

export type SyncBuckets = Record<BucketedTableKey, BucketHashes>;

/** Everything the client needs to know which buckets changed next time. */
export interface SyncState {
  schema: number;
  tokens: SyncTokens;
  buckets: SyncBuckets;
  syncedAt: number;
}

/** Shape of `GET /api/preload/version`. */
export interface ServerVersion {
  schema: number;
  tokens: SyncTokens;
}

export type FullReloadReason =
  | "no-cache"
  | "no-state"
  | "schema-mismatch"
  | "server-schema-mismatch"
  | "stale-state";

export type SyncDecision =
  | { action: "none" }
  | { action: "delta"; tables: SyncTableKey[] }
  | { action: "full"; reason: FullReloadReason };

/**
 * Decides how to reconcile the local cache with the server version probe.
 *
 * - no cache / no state / schema drift / stale state → full preload
 * - changed tokens → download only the buckets for the changed tables
 * - everything equal → nothing to do
 */
export function decideSyncAction({
  hasCache,
  state,
  serverVersion,
  now,
}: {
  hasCache: boolean;
  state: SyncState | null | undefined;
  serverVersion: ServerVersion;
  now: number;
}): SyncDecision {
  if (!hasCache) return { action: "full", reason: "no-cache" };
  if (!state) return { action: "full", reason: "no-state" };
  if (state.schema !== DELTA_SCHEMA_VERSION) return { action: "full", reason: "schema-mismatch" };
  if (serverVersion.schema !== state.schema) return { action: "full", reason: "server-schema-mismatch" };
  if (now - state.syncedAt > FULL_RELOAD_MAX_AGE_MS) return { action: "full", reason: "stale-state" };

  const tables: SyncTableKey[] = [];
  if (state.tokens.links !== serverVersion.tokens.links) tables.push("links");
  if (state.tokens.linkFacets !== serverVersion.tokens.linkFacets) tables.push("linkFacets");
  if (state.tokens.domainFavicons !== serverVersion.tokens.domainFavicons) tables.push("domainFavicons");
  if (state.tokens.small !== serverVersion.tokens.small) tables.push("small");

  if (tables.length === 0) return { action: "none" };
  return { action: "delta", tables };
}

// ─── Delta application ───────────────────────────────────────────────────────

export interface DeltaBucketRows<Row> {
  hash: string;
  rows: Row[];
}

export interface DeltaTable<Row> {
  changed: Record<string, DeltaBucketRows<Row>>;
  removed: string[];
}

/** Wire shape of `POST /api/preload/delta`. Row shapes match /api/preload. */
export interface DeltaResponse {
  schema?: number;
  tokens: SyncTokens;
  links?: DeltaTable<DeltaRow>;
  linkFacets?: DeltaTable<DeltaRow>;
  domainFavicons?: DeltaTable<DeltaRow>;
  small?: { collections: unknown[]; facets: unknown[]; settings: unknown };
}

/** A loosely-typed server row (the client only reads ids/domains from it). */
export type DeltaRow = Record<string, unknown>;

/** Client snapshot: the stored preload payload, keyed loosely on purpose. */
export type PreloadSnapshotData = Record<string, unknown>;

/** Request body for `POST /api/preload/delta` (only the changed tables). */
export interface DeltaRequest {
  schema: number;
  tables: {
    links?: { buckets: BucketHashes };
    linkFacets?: { buckets: BucketHashes };
    domainFavicons?: { buckets: BucketHashes };
    small?: Record<string, never>;
  };
}

/** Builds the delta request from the stored state and the changed tables. */
export function buildDeltaRequest(state: SyncState, tables: SyncTableKey[]): DeltaRequest {
  const request: DeltaRequest = { schema: DELTA_SCHEMA_VERSION, tables: {} };
  for (const table of tables) {
    if (table === "small") {
      request.tables.small = {};
    } else {
      request.tables[table] = { buckets: { ...(state.buckets[table] ?? {}) } };
    }
  }
  return request;
}

/**
 * Reconciles one bucketed table: a changed bucket's local rows are fully
 * replaced by the returned rows (so deletes/renames/moves are covered), and a
 * removed bucket's local rows are dropped. Returns a new array; never mutates.
 */
export function applyBucketedDelta<Row>(
  rows: Row[],
  delta: DeltaTable<Row> | null | undefined,
  idOf: (row: Row) => string,
): Row[] {
  const changed = delta?.changed ?? {};
  const removed = new Set(delta?.removed ?? []);

  const next: Row[] = [];
  for (const row of rows) {
    const bucket = bucketOf(idOf(row));
    if (bucket in changed || removed.has(bucket)) continue;
    next.push(row);
  }
  for (const bucket of Object.keys(changed)) {
    const entry = changed[bucket];
    if (!entry) continue;
    for (const row of entry.rows) next.push(row);
  }
  return next;
}

function mergeBucketMap(map: BucketHashes, delta: DeltaTable<DeltaRow>): void {
  for (const [bucket, entry] of Object.entries(delta.changed ?? {})) {
    if (entry) map[bucket] = entry.hash;
  }
  for (const bucket of delta.removed ?? []) delete map[bucket];
}

const rowsOf = (value: unknown): DeltaRow[] => (Array.isArray(value) ? (value as DeltaRow[]) : []);

/**
 * Applies a delta response to a client snapshot, returning a NEW snapshot and a
 * NEW sync state. Bucketed tables are reconciled in place (bucket-granular),
 * while `small` (collections/facets/settings) is replaced wholesale. Inputs are
 * never mutated.
 */
export function applyDeltaResponse(
  snapshot: PreloadSnapshotData,
  state: SyncState,
  response: DeltaResponse,
): { snapshot: PreloadSnapshotData; state: SyncState } {
  const nextSnapshot: PreloadSnapshotData = { ...snapshot };
  const buckets: SyncBuckets = {
    links: { ...state.buckets.links },
    linkFacets: { ...state.buckets.linkFacets },
    domainFavicons: { ...state.buckets.domainFavicons },
  };
  // The response carries a token for all four tables, but only the tables
  // actually present were requested (and therefore applied). Advancing a token
  // for a table we did not fetch would silently skip a change that landed
  // between the version probe and the delta request, so absent tables keep
  // their previous token and get picked up by the next check.
  const tokens: SyncTokens = { ...state.tokens };

  if (response.links) {
    nextSnapshot.links = applyBucketedDelta(rowsOf(snapshot.links), response.links, (row) => String(row.id));
    mergeBucketMap(buckets.links, response.links);
    tokens.links = response.tokens.links;
  }
  if (response.linkFacets) {
    nextSnapshot.linkFacets = applyBucketedDelta(rowsOf(snapshot.linkFacets), response.linkFacets, (row) => String(row.id));
    mergeBucketMap(buckets.linkFacets, response.linkFacets);
    tokens.linkFacets = response.tokens.linkFacets;
  }
  if (response.domainFavicons) {
    nextSnapshot.domainFavicons = applyBucketedDelta(rowsOf(snapshot.domainFavicons), response.domainFavicons, (row) => String(row.domain));
    mergeBucketMap(buckets.domainFavicons, response.domainFavicons);
    tokens.domainFavicons = response.tokens.domainFavicons;
  }
  if (response.small) {
    nextSnapshot.collections = response.small.collections;
    nextSnapshot.facets = response.small.facets;
    nextSnapshot.settings = response.small.settings;
    tokens.small = response.tokens.small;
  }

  const nextState: SyncState = {
    schema: response.schema ?? state.schema,
    tokens,
    buckets,
    syncedAt: Date.now(),
  };

  return { snapshot: nextSnapshot, state: nextState };
}
