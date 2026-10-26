import { createHash } from "node:crypto";
import { and, eq, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgTransactionConfig } from "drizzle-orm/pg-core";
import {
  domainFavicons,
  facetDefinitions,
  linkFacets,
  links,
  smartCollections,
  userSettings,
} from "@/db/schema";
import { ensureDashboards } from "@/lib/dashboards-server";
import type { StarboardDb } from "@/lib/db";

/**
 * Bucketed content-fingerprint diffing.
 *
 * The Neon free plan meters DB→app transfer, so we never re-send a whole
 * library when only a little changed. Fingerprints/hashes are computed INSIDE
 * Postgres (`md5`, `string_agg`) so only tiny token/bucket strings leave the DB
 * on a cheap check; full rows leave only for buckets that actually changed.
 *
 * Everything here is transaction-shaped and takes a `StarboardDb` as its first
 * argument so it can be exercised against PGlite in tests.
 */

export const DELTA_SCHEMA_VERSION = 1;

/** One consistent read snapshot for every query in a response. */
export const READ_TX: PgTransactionConfig = { isolationLevel: "repeatable read", accessMode: "read only" };

/** First two Unicode code points of an id — mirror of SQL `left(id, 2)`. */
export function bucketOf(id: string): string {
  return Array.from(id).slice(0, 2).join("");
}

/** Empty-table aggregate results so a missing total is deterministic. */
const EMPTY_TOTAL_HASH = createHash("md5").update("").digest("hex").slice(0, 16);

export type BucketHashes = Record<string, string>;

export type BucketedTableKey = "links" | "linkFacets" | "domainFavicons";
export type SyncTableKey = BucketedTableKey | "small";

export interface Tokens {
  links: string;
  linkFacets: string;
  domainFavicons: string;
  small: string;
}

export interface PreloadSync {
  schema: number;
  tokens: Tokens;
  buckets: Record<BucketedTableKey, BucketHashes>;
}

export type DeltaOutcome<T> = { status: "ok"; body: T } | { status: "full-reload-required" };

// ─── Row shapes (exactly the columns /api/preload returns today) ─────────────

export const linkRowShape = {
  id: links.id,
  url: links.url,
  title: links.title,
  originalTitle: links.originalTitle,
  description: links.description,
  faviconUrl: links.faviconUrl,
  capturedAt: links.capturedAt,
  lastVisitedAt: links.lastVisitedAt,
  lastModifiedAt: links.lastModifiedAt,
  visitCount: links.visitCount,
  source: links.source,
} as const;

export const linkFacetRowShape = {
  id: linkFacets.id,
  linkId: linkFacets.linkId,
  facetDefinitionId: linkFacets.facetDefinitionId,
  numericValue: linkFacets.numericValue,
  textContent: linkFacets.textContent,
} as const;

export const domainFaviconRowShape = {
  domain: domainFavicons.domain,
  userId: domainFavicons.userId,
  faviconSource: domainFavicons.faviconSource,
  lastFetchedAt: domainFavicons.lastFetchedAt,
  updatedAt: domainFavicons.updatedAt,
} as const;

export const extensionLinkRowShape = {
  id: links.id,
  url: links.url,
  title: links.title,
  lastModifiedAt: links.lastModifiedAt,
  capturedAt: links.capturedAt,
} as const;

export interface LinkRow {
  id: string;
  url: string;
  title: string;
  originalTitle: string | null;
  description: string | null;
  faviconUrl: string | null;
  capturedAt: Date;
  lastVisitedAt: Date | null;
  lastModifiedAt: Date | null;
  visitCount: number;
  source: string;
}

export interface LinkFacetRow {
  id: string;
  linkId: string;
  facetDefinitionId: string;
  numericValue: number | null;
  textContent: string | null;
}

export interface DomainFaviconRow {
  domain: string;
  userId: string;
  faviconSource: string;
  lastFetchedAt: Date | null;
  updatedAt: Date;
}

export type DomainFaviconDeltaRow = DomainFaviconRow & { faviconData: null };

export interface ExtensionLinkRow {
  id: string;
  url: string;
  title: string;
  lastModifiedAt: Date | null;
  capturedAt: Date;
}

// ─── Fingerprints (computed in Postgres; only the hash leaves the DB) ────────
// `ROW(...)::text` keeps NULLs distinguishable and covers exactly the columns
// each endpoint returns.

export const LINKS_FINGERPRINT = sql`md5(ROW(id, url, title, original_title, description, favicon_url, captured_at, last_visited_at, last_modified_at, visit_count, source)::text)`;

export const LINK_FACETS_FINGERPRINT = sql`md5(ROW(id, link_id, facet_definition_id, numeric_value, text_content)::text)`;

export const DOMAIN_FAVICONS_FINGERPRINT = sql`md5(ROW(domain, user_id, favicon_source, last_fetched_at, updated_at)::text)`;

/** The extension only syncs these columns, so visits never move its token. */
export const EXTENSION_LINKS_FINGERPRINT = sql`md5(ROW(id, url, title, last_modified_at, captured_at)::text)`;

interface BucketedDef {
  table: string;
  id: string;
  fingerprint: SQL;
}

const LINK_DEF: BucketedDef = { table: "links", id: "id", fingerprint: LINKS_FINGERPRINT };
const LINK_FACET_DEF: BucketedDef = { table: "link_facets", id: "id", fingerprint: LINK_FACETS_FINGERPRINT };
const DOMAIN_FAVICON_DEF: BucketedDef = { table: "domain_favicons", id: "domain", fingerprint: DOMAIN_FAVICONS_FINGERPRINT };
const EXTENSION_LINK_DEF: BucketedDef = { table: "links", id: "id", fingerprint: EXTENSION_LINKS_FINGERPRINT };

const SMALL_TABLES = ["smart_collections", "facet_definitions", "user_settings"] as const;

/**
 * One query per bucketed table that returns both the per-bucket hashes and the
 * whole-table total (via `GROUPING SETS`). The total row has `bucket = NULL`.
 * `hash` is 16 hex chars so a bucket hash is simply its first 12 (matching
 * `left(md5(string_agg(...)), 12)`).
 */
export function bucketTokenSql(def: BucketedDef, userId: string): SQL {
  const bucket = sql`left(${sql.identifier(def.id)}, 2)`;
  return sql`
    select ${bucket} as bucket,
           count(*)::int as n,
           left(md5(coalesce(string_agg(${def.fingerprint}, '' order by ${sql.identifier(def.id)}), '')), 16) as hash
    from ${sql.identifier(def.table)}
    where user_id = ${userId}
    group by grouping sets ((${bucket}), ())
  `;
}

/** Whole-row aggregate for a non-bucketed "small" table (`md5(t::text)`). */
export function smallTableAggSql(table: string, userId: string): SQL {
  const t = sql.identifier("t");
  return sql`
    select count(*)::int as n,
           left(md5(coalesce(string_agg(md5(${t}::text), '' order by ${t}.id), '')), 16) as hash
    from ${sql.identifier(table)} ${t}
    where ${t}.user_id = ${userId}
  `;
}

/** postgres-js `execute()` yields an array; PGlite yields `{ rows }`. */
export function rowsOf<Row>(result: unknown): Row[] {
  if (Array.isArray(result)) return result as Row[];
  const rows = (result as { rows?: unknown } | null | undefined)?.rows;
  return Array.isArray(rows) ? (rows as Row[]) : [];
}

async function computeBucketed(
  database: StarboardDb,
  userId: string,
  def: BucketedDef,
): Promise<{ token: string; buckets: BucketHashes }> {
  const rows = rowsOf<{ bucket: string | null; n: number; hash: string | null }>(await database.execute(bucketTokenSql(def, userId)));
  const buckets: BucketHashes = {};
  let total: { n: number; hash: string } | null = null;
  for (const row of rows) {
    if (row.bucket === null) total = { n: row.n, hash: row.hash ?? EMPTY_TOTAL_HASH };
    else buckets[row.bucket] = (row.hash ?? "").slice(0, 12);
  }
  const n = total?.n ?? 0;
  const hash = total?.hash ?? EMPTY_TOTAL_HASH;
  return { token: `${n}:${hash}`, buckets };
}

/**
 * Totals-only token query (no per-bucket rows). The cheap version/head checks
 * use this so a no-change check returns ONE small row per table instead of the
 * 256-row bucket list (which would cost ~10 KB of DB egress per check).
 */
async function computeTotalToken(database: StarboardDb, userId: string, def: BucketedDef): Promise<string> {
  const [row] = rowsOf<{ n: number; hash: string | null }>(
    await database.execute(sql`
      select count(*)::int as n,
             left(md5(coalesce(string_agg(${def.fingerprint}, '' order by ${sql.identifier(def.id)}), '')), 16) as hash
      from ${sql.identifier(def.table)}
      where user_id = ${userId}
    `),
  );
  return `${row?.n ?? 0}:${row?.hash ?? EMPTY_TOTAL_HASH}`;
}

async function computeSmallToken(database: StarboardDb, userId: string): Promise<string> {
  const parts: string[] = [];
  for (const table of SMALL_TABLES) {
    const [row] = rowsOf<{ n: number; hash: string | null }>(await database.execute(smallTableAggSql(table, userId)));
    parts.push(`${row?.n ?? 0}:${row?.hash ?? EMPTY_TOTAL_HASH}`);
  }
  return createHash("md5").update(parts.join("|")).digest("hex");
}

/** All four web tokens plus the three bucket maps, computed in one snapshot. */
export async function computePreloadSync(database: StarboardDb, userId: string): Promise<PreloadSync> {
  const linksR = await computeBucketed(database, userId, LINK_DEF);
  const linkFacetsR = await computeBucketed(database, userId, LINK_FACET_DEF);
  const domainFaviconsR = await computeBucketed(database, userId, DOMAIN_FAVICON_DEF);
  const small = await computeSmallToken(database, userId);
  return {
    schema: DELTA_SCHEMA_VERSION,
    tokens: { links: linksR.token, linkFacets: linkFacetsR.token, domainFavicons: domainFaviconsR.token, small },
    buckets: { links: linksR.buckets, linkFacets: linkFacetsR.buckets, domainFavicons: domainFaviconsR.buckets },
  };
}

/** Tiny token-only read used by GET /api/preload/version (totals only, no bucket rows). */
export async function getPreloadTokens(database: StarboardDb, userId: string): Promise<Tokens> {
  return database.transaction(async (tx) => {
    const t = tx as unknown as StarboardDb;
    const [linksT, linkFacetsT, domainFaviconsT, small] = [
      await computeTotalToken(t, userId, LINK_DEF),
      await computeTotalToken(t, userId, LINK_FACET_DEF),
      await computeTotalToken(t, userId, DOMAIN_FAVICON_DEF),
      await computeSmallToken(t, userId),
    ];
    return { links: linksT, linkFacets: linkFacetsT, domainFavicons: domainFaviconsT, small };
  }, READ_TX);
}

// ─── "small" tables (collections + facets + settings) ────────────────────────

export async function loadSmallTables(database: StarboardDb, userId: string) {
  const [allCollections, allFacets, settingsRow] = await Promise.all([
    database.select().from(smartCollections).where(eq(smartCollections.userId, userId)).execute(),
    database.select().from(facetDefinitions).where(eq(facetDefinitions.userId, userId)).execute(),
    database.select().from(userSettings).where(eq(userSettings.userId, userId)).execute().then((rows) => rows[0]),
  ]);
  return { allCollections, allFacets, settingsRow };
}

export type SmallTables = Awaited<ReturnType<typeof loadSmallTables>>;

function normalizeJson(val: unknown): unknown {
  return typeof val === "string" ? JSON.parse(val) : val;
}

/**
 * Normalizes the small-table rows and runs the one-time dashboards migration.
 * The migration is a write, so it must stay outside the read-only snapshot
 * transaction (the caller invokes this only after that transaction commits).
 */
export async function shapeSmallPayload(database: StarboardDb, userId: string, tables: SmallTables) {
  const { allCollections, allFacets } = tables;
  let settings: typeof tables.settingsRow | null = tables.settingsRow ?? null;
  if (!settings?.dashboards) {
    const migrated = await ensureDashboards(database, userId, allCollections).catch((e) => {
      console.error("[preload] dashboard migration failed:", e);
      return null;
    });
    if (migrated) {
      settings = settings ? { ...settings, dashboards: migrated.dashboards } : null;
      for (const c of allCollections) {
        const p = migrated.placements[c.id];
        if (p) Object.assign(c, { dashboardId: p.dashboardId, layoutPosition: p.layoutPosition });
      }
      if (!settings) {
        settings = (await database.select().from(userSettings).where(eq(userSettings.userId, userId)).execute())[0] ?? null;
      }
    }
  }

  return {
    collections: allCollections.map((c) => ({
      ...c,
      filterRules: normalizeJson(c.filterRules),
      displaySettings: normalizeJson(c.displaySettings),
      layoutPosition: c.layoutPosition ? normalizeJson(c.layoutPosition) : null,
      omnibarTokens: c.omnibarTokens ? normalizeJson(c.omnibarTokens) : [],
    })),
    facets: allFacets,
    settings,
  };
}

export type SmallPayload = Awaited<ReturnType<typeof shapeSmallPayload>>;

// ─── Web delta ───────────────────────────────────────────────────────────────

export interface DeltaBucketRows<Row> {
  hash: string;
  rows: Row[];
}

export interface DeltaTable<Row> {
  changed: Record<string, DeltaBucketRows<Row>>;
  removed: string[];
}

export interface PreloadDeltaResponse {
  schema: number;
  tokens: Tokens;
  links?: DeltaTable<LinkRow>;
  linkFacets?: DeltaTable<LinkFacetRow>;
  domainFavicons?: DeltaTable<DomainFaviconDeltaRow>;
  small?: SmallPayload;
}

interface ParsedPreloadDelta {
  links?: BucketHashes;
  linkFacets?: BucketHashes;
  domainFavicons?: BucketHashes;
  small: boolean;
}

function parseBucketHashes(value: unknown): BucketHashes | null {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) return null;
  const out: BucketHashes = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v !== "string") return null;
    out[k] = v;
  }
  return out;
}

function parsePreloadDeltaRequest(body: unknown): ParsedPreloadDelta | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as { schema?: unknown; tables?: unknown };
  if (b.schema !== DELTA_SCHEMA_VERSION) return null;
  if (!b.tables || typeof b.tables !== "object" || Array.isArray(b.tables)) return null;

  const t = b.tables as Record<string, unknown>;
  const parsed: ParsedPreloadDelta = { small: false };
  for (const key of ["links", "linkFacets", "domainFavicons"] as const) {
    const raw = t[key];
    if (raw === undefined) continue;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const buckets = parseBucketHashes((raw as { buckets?: unknown }).buckets);
    if (buckets === null) return null;
    parsed[key] = buckets;
  }
  if (t.small !== undefined) {
    if (!t.small || typeof t.small !== "object" || Array.isArray(t.small)) return null;
    parsed.small = true;
  }
  return parsed;
}

/**
 * Decides which server buckets to send and which client buckets to drop.
 * A missing/empty client map means "send everything" (seed or recovery).
 */
function diffBuckets(client: BucketHashes, server: BucketHashes): { toFetch: string[]; removed: string[] } {
  const clientKeys = Object.keys(client);
  if (clientKeys.length === 0) return { toFetch: Object.keys(server), removed: [] };
  const toFetch = Object.keys(server).filter((b) => server[b] !== client[b]);
  const removed = clientKeys.filter((b) => !(b in server));
  return { toFetch, removed };
}

function bucketIn(column: SQLWrapper, buckets: string[]): SQL {
  return sql`left(${column}, 2) in (${sql.join(buckets.map((b) => sql`${b}`), sql`, `)})`;
}

function groupRowsById<Row extends { id: string }>(
  rows: Row[],
  toFetch: string[],
  server: BucketHashes,
): Record<string, DeltaBucketRows<Row>> {
  const changed: Record<string, DeltaBucketRows<Row>> = {};
  for (const b of toFetch) changed[b] = { hash: server[b], rows: [] };
  for (const row of rows) {
    const bucket = bucketOf(row.id);
    changed[bucket]?.rows.push(row);
  }
  return changed;
}

async function fetchLinkBuckets(
  database: StarboardDb,
  userId: string,
  client: BucketHashes,
  server: BucketHashes,
): Promise<DeltaTable<LinkRow>> {
  const { toFetch, removed } = diffBuckets(client, server);
  if (!toFetch.length) return { changed: {}, removed };
  const rows = (await database
    .select(linkRowShape)
    .from(links)
    .where(and(eq(links.userId, userId), bucketIn(links.id, toFetch)))
    .orderBy(links.id)
    .execute()) as LinkRow[];
  return { changed: groupRowsById(rows, toFetch, server), removed };
}

async function fetchLinkFacetBuckets(
  database: StarboardDb,
  userId: string,
  client: BucketHashes,
  server: BucketHashes,
): Promise<DeltaTable<LinkFacetRow>> {
  const { toFetch, removed } = diffBuckets(client, server);
  if (!toFetch.length) return { changed: {}, removed };
  const rows = (await database
    .select(linkFacetRowShape)
    .from(linkFacets)
    .where(and(eq(linkFacets.userId, userId), bucketIn(linkFacets.id, toFetch)))
    .orderBy(linkFacets.id)
    .execute()) as LinkFacetRow[];
  return { changed: groupRowsById(rows, toFetch, server), removed };
}

async function fetchDomainFaviconBuckets(
  database: StarboardDb,
  userId: string,
  client: BucketHashes,
  server: BucketHashes,
): Promise<DeltaTable<DomainFaviconDeltaRow>> {
  const { toFetch, removed } = diffBuckets(client, server);
  if (!toFetch.length) return { changed: {}, removed };
  const rows = (await database
    .select(domainFaviconRowShape)
    .from(domainFavicons)
    .where(and(eq(domainFavicons.userId, userId), bucketIn(domainFavicons.domain, toFetch)))
    .orderBy(domainFavicons.domain)
    .execute()) as DomainFaviconRow[];
  const mapped: DomainFaviconDeltaRow[] = rows.map((d) => ({ ...d, faviconData: null }));
  const changed: Record<string, DeltaBucketRows<DomainFaviconDeltaRow>> = {};
  for (const b of toFetch) changed[b] = { hash: server[b], rows: [] };
  for (const row of mapped) changed[bucketOf(row.domain)]?.rows.push(row);
  return { changed, removed };
}

/** Builds the POST /api/preload/delta response (or signals a full reload). */
export async function buildPreloadDelta(
  database: StarboardDb,
  userId: string,
  body: unknown,
): Promise<DeltaOutcome<PreloadDeltaResponse>> {
  const parsed = parsePreloadDeltaRequest(body);
  if (!parsed) return { status: "full-reload-required" };

  const result = await database.transaction(
    async (tx) => {
      const t = tx as unknown as StarboardDb;
      const linksR = await computeBucketed(t, userId, LINK_DEF);
      const linkFacetsR = await computeBucketed(t, userId, LINK_FACET_DEF);
      const domainFaviconsR = await computeBucketed(t, userId, DOMAIN_FAVICON_DEF);
      const small = await computeSmallToken(t, userId);

      const response: PreloadDeltaResponse = {
        schema: DELTA_SCHEMA_VERSION,
        tokens: { links: linksR.token, linkFacets: linkFacetsR.token, domainFavicons: domainFaviconsR.token, small },
      };
      if (parsed.links) response.links = await fetchLinkBuckets(t, userId, parsed.links, linksR.buckets);
      if (parsed.linkFacets) response.linkFacets = await fetchLinkFacetBuckets(t, userId, parsed.linkFacets, linkFacetsR.buckets);
      if (parsed.domainFavicons) response.domainFavicons = await fetchDomainFaviconBuckets(t, userId, parsed.domainFavicons, domainFaviconsR.buckets);
      const smallTables = parsed.small ? await loadSmallTables(t, userId) : undefined;
      return { response, smallTables };
    },
    READ_TX,
  );

  if (parsed.small && result.smallTables) {
    result.response.small = await shapeSmallPayload(database, userId, result.smallTables);
  }
  return { status: "ok", body: result.response };
}

// ─── Extension sync ──────────────────────────────────────────────────────────

export interface SyncLink {
  id: string;
  url: string;
  title: string;
  updatedAt: number;
}

export const linkVersion = (l: { lastModifiedAt: Date | null; capturedAt: Date }) =>
  (l.lastModifiedAt ?? l.capturedAt).getTime();

export const toSyncLink = (row: ExtensionLinkRow): SyncLink => ({
  id: row.id,
  url: row.url,
  title: row.title,
  updatedAt: linkVersion(row),
});

export async function computeExtensionMeta(
  database: StarboardDb,
  userId: string,
): Promise<{ token: string; buckets: BucketHashes }> {
  return computeBucketed(database, userId, EXTENSION_LINK_DEF);
}

/** Token for GET /api/ext/sync/head (totals only, no bucket rows). */
export async function getExtensionLinkToken(database: StarboardDb, userId: string): Promise<string> {
  return database.transaction(
    (tx) => computeTotalToken(tx as unknown as StarboardDb, userId, EXTENSION_LINK_DEF),
    READ_TX,
  );
}

/** Token + bucket map so a full GET /api/ext/sync can seed client state. */
export async function getExtensionSyncMeta(
  database: StarboardDb,
  userId: string,
): Promise<{ token: string; buckets: BucketHashes }> {
  const meta = await database.transaction(
    (tx) => computeExtensionMeta(tx as unknown as StarboardDb, userId),
    READ_TX,
  );
  return { token: meta.token, buckets: meta.buckets };
}

export interface ExtensionDeltaResponse {
  schema: number;
  token: string;
  changed: Record<string, { hash: string; links: SyncLink[] }>;
  removed: string[];
  serverTime: number;
}

export function parseExtensionDeltaRequest(body: unknown): BucketHashes | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as { schema?: unknown; buckets?: unknown };
  if (b.schema !== DELTA_SCHEMA_VERSION) return null;
  return parseBucketHashes(b.buckets);
}

/** Builds the POST /api/ext/sync/delta response (or signals a full reload). */
export async function buildExtensionDelta(
  database: StarboardDb,
  userId: string,
  body: unknown,
): Promise<DeltaOutcome<ExtensionDeltaResponse>> {
  const client = parseExtensionDeltaRequest(body);
  if (client === null) return { status: "full-reload-required" };

  const result = await database.transaction(
    async (tx) => {
      const t = tx as unknown as StarboardDb;
      const meta = await computeExtensionMeta(t, userId);
      const { toFetch, removed } = diffBuckets(client, meta.buckets);
      const changed: Record<string, { hash: string; links: SyncLink[] }> = {};
      for (const b of toFetch) changed[b] = { hash: meta.buckets[b], links: [] };
      if (toFetch.length) {
        const rows = (await t
          .select(extensionLinkRowShape)
          .from(links)
          .where(and(eq(links.userId, userId), bucketIn(links.id, toFetch)))
          .orderBy(links.id)
          .execute()) as ExtensionLinkRow[];
        for (const row of rows) changed[bucketOf(row.id)]?.links.push(toSyncLink(row));
      }
      return { token: meta.token, changed, removed, serverTime: Date.now() };
    },
    READ_TX,
  );

  return {
    status: "ok",
    body: { schema: DELTA_SCHEMA_VERSION, ...result },
  };
}
