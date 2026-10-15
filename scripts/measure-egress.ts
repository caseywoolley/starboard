/**
 * Estimates the JSON egress of the preload / extension sync endpoints against a
 * PGlite fixture shaped like a large real library (Casey's data). Everything is
 * local — no DATABASE_URL and no network are needed.
 *
 * Run with:  npx tsx scripts/measure-egress.ts
 *
 * The numbers approximate "what leaves the database" (JSON.stringify of the
 * rows the endpoints return). They are the *uncompressed* JSON bytes; the web
 * app additionally gzips /api/preload, so a gzip column is included for flavour.
 */
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { domainFavicons, facetDefinitions, linkFacets, links, smartCollections, userSettings } from "@/db/schema";
import { bootstrapStatements, type StarboardDb } from "@/lib/db";
import {
  DELTA_SCHEMA_VERSION,
  buildExtensionDelta,
  buildPreloadDelta,
  computeExtensionMeta,
  getPreloadTokens,
  toSyncLink,
  extensionLinkRowShape,
} from "@/lib/delta-sync";
import { buildPreloadSnapshotFor } from "@/lib/preload-snapshot";

const USER = "casey";
const N_LINKS = 6404;
const N_LINK_FACETS = 5818;
const N_FAVICONS = 2458;
const N_FACETS = 255;
const N_COLLECTIONS = 9;

// ─── deterministic random ────────────────────────────────────────────────────

function mulberry32(seed: number) {
  return function next() {
    seed += 0x6d2b79f5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(0x5ca9b0a4);

function uuid(): string {
  const hex = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += "-";
    else if (i === 14) out += "4";
    else if (i === 19) out += hex[8 + Math.floor(rand() * 4)];
    else out += hex[Math.floor(rand() * 16)];
  }
  return out;
}

function urlFor(i: number): string {
  const host = ["github.com", "nytimes.com", "substack.com", "arxiv.org", "youtube.com", "medium.com", "wikipedia.org"][i % 7];
  const pad = "x".repeat(Math.max(0, 45 - host.length - String(i).length));
  return `https://${host}/article/${i}/${pad}`;
}

function titleFor(i: number): string {
  const base = `A reasonably long article title number ${i}`;
  return base.length >= 40 ? base.slice(0, 44) : base.padEnd(40, ".");
}

async function seed(db: StarboardDb): Promise<void> {
  const linkRows: Array<typeof links.$inferInsert> = [];
  const linkIds: string[] = [];
  for (let i = 0; i < N_LINKS; i++) {
    const id = uuid();
    linkIds.push(id);
    linkRows.push({
      id,
      userId: USER,
      url: urlFor(i),
      title: titleFor(i),
      originalTitle: titleFor(i + 1),
      description: i % 3 === 0 ? `Description for link ${i}` : null,
      faviconUrl: `https://icons.example/${i}.png`,
      capturedAt: new Date(Date.UTC(2024, 0, 1) + i * 60_000),
      lastVisitedAt: i % 2 === 0 ? new Date(Date.UTC(2026, 0, 1) + i * 60_000) : null,
      lastModifiedAt: i % 5 === 0 ? new Date(Date.UTC(2025, 5, 1) + i * 60_000) : null,
      visitCount: i % 23,
      source: "import_starmarks",
    });
  }
  await insertChunked(db, links, linkRows);

  const facetRows: Array<typeof facetDefinitions.$inferInsert> = [];
  for (let i = 0; i < N_FACETS; i++) {
    facetRows.push({ id: uuid(), userId: USER, name: `Facet ${i}`, type: i % 2 === 0 ? "tag" : "rating", useCount: i, createdAt: new Date("2024-01-01T00:00:00Z") });
  }
  await insertChunked(db, facetDefinitions, facetRows);
  const facetIds = facetRows.map((f) => f.id as string);

  const linkFacetRows: Array<typeof linkFacets.$inferInsert> = [];
  for (let i = 0; i < N_LINK_FACETS; i++) {
    linkFacetRows.push({
      id: uuid(),
      linkId: linkIds[i],
      facetDefinitionId: facetIds[i % facetIds.length],
      userId: USER,
      numericValue: i % 5 === 0 ? (i % 100) + 1 : null,
      textContent: i % 2 === 0 ? `tag-${i}` : null,
      createdAt: new Date("2024-06-01T00:00:00Z"),
      updatedAt: new Date("2025-01-01T00:00:00Z"),
    });
  }
  await insertChunked(db, linkFacets, linkFacetRows);

  const faviconRows: Array<typeof domainFavicons.$inferInsert> = [];
  const faviconData = Buffer.alloc(1200, 0x42).toString("base64"); // ~1.6 KB
  for (let i = 0; i < N_FAVICONS; i++) {
    faviconRows.push({
      domain: `site-${i}.example`,
      userId: USER,
      faviconSource: i % 4 === 0 ? "custom" : "default",
      faviconData,
      lastFetchedAt: new Date("2025-01-01T00:00:00Z"),
      updatedAt: new Date("2025-02-01T00:00:00Z"),
    });
  }
  await insertChunked(db, domainFavicons, faviconRows);

  const collectionRows: Array<typeof smartCollections.$inferInsert> = [];
  for (let i = 0; i < N_COLLECTIONS; i++) {
    collectionRows.push({
      id: uuid(),
      userId: USER,
      name: `Collection ${i}`,
      description: `A saved search number ${i}`,
      filterRules: { groups: [{ op: "and", conditions: [{ field: "title", op: "contains", value: `topic-${i}` }] }] },
      displaySettings: { viewMode: "icons", showFavicon: true, showTitle: true, showDescription: true, showRating: true, showDates: true, showVisitCount: true, showSource: false, showTags: true },
      omnibarTokens: [],
      isPinned: i < 3,
      createdAt: new Date("2024-03-01T00:00:00Z"),
      updatedAt: new Date("2025-01-01T00:00:00Z"),
    });
  }
  await insertChunked(db, smartCollections, collectionRows);

  await db.insert(userSettings).values({
    id: uuid(),
    userId: USER,
    dashboards: [{ id: "home", name: "Home" }],
    theme: "glass-dark",
    gridColumns: 6,
  });
}

async function insertChunked<T extends object>(db: StarboardDb, table: Parameters<StarboardDb["insert"]>[0], rows: T[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await db.insert(table).values(rows.slice(i, i + 500) as any);
  }
}

// ─── measurement helpers ─────────────────────────────────────────────────────

interface Row {
  scenario: string;
  json: number;
  gzip: number;
}

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const gz = (value: unknown) => gzipSync(Buffer.from(JSON.stringify(value))).length;

function ok<T>(outcome: { status: "ok"; body: T } | { status: "full-reload-required" }): T {
  if (outcome.status !== "ok") throw new Error("expected ok");
  return outcome.body;
}

async function main() {
  const client = new PGlite();
  for (const stmt of bootstrapStatements) await client.exec(stmt);
  const db = drizzle(client, { schema }) as unknown as StarboardDb;

  process.stdout.write("Seeding PGlite fixture…\n");
  const t0 = Date.now();
  await seed(db);
  process.stdout.write(`Seeded in ${((Date.now() - t0) / 1000).toFixed(1)}s\n\n`);

  const rows: Row[] = [];

  // Full preload (old shape vs new shape with `sync`).
  const full = await buildPreloadSnapshotFor(db, USER);
  const oldFull: Record<string, unknown> = { ...full };
  delete oldFull.sync;
  rows.push({ scenario: "Old full /api/preload", json: bytes(oldFull), gzip: gz(oldFull) });
  rows.push({ scenario: "New full /api/preload (+sync)", json: bytes(full), gzip: gz(full) });

  // Version check.
  const version = { schema: DELTA_SCHEMA_VERSION, tokens: await getPreloadTokens(db, USER) };
  rows.push({ scenario: "GET /api/preload/version", json: bytes(version), gzip: gz(version) });

  // Delta with no changed table (client already up to date).
  const noChange = ok(await buildPreloadDelta(db, USER, { schema: DELTA_SCHEMA_VERSION, tables: {} }));
  rows.push({ scenario: "Delta (nothing changed)", json: bytes(noChange), gzip: gz(noChange) });

  const baseline = full.sync.buckets.links;
  const linkIds = (await db.select({ id: links.id }).from(links).where(eq(links.userId, USER))).map((l) => l.id);
  const saveVisit = async (id: string) => {
    const [row] = await db.select({ visitCount: links.visitCount, lastVisitedAt: links.lastVisitedAt }).from(links).where(eq(links.id, id));
    await db.update(links).set({ visitCount: sql`${links.visitCount} + 1`, lastVisitedAt: new Date() }).where(eq(links.id, id));
    return row;
  };
  const restoreVisit = (id: string, row: { visitCount: number | null; lastVisitedAt: Date | null }) =>
    db.update(links).set({ visitCount: row.visitCount ?? 0, lastVisitedAt: row.lastVisitedAt }).where(eq(links.id, id));

  // Delta after 1 visit.
  const saved1 = await saveVisit(linkIds[0]);
  const oneVisit = ok(await buildPreloadDelta(db, USER, { schema: DELTA_SCHEMA_VERSION, tables: { links: { buckets: baseline } } }));
  rows.push({ scenario: "Delta after 1 visit", json: bytes(oneVisit), gzip: gz(oneVisit) });
  await restoreVisit(linkIds[0], saved1);

  // Delta after 10 visits.
  const saved10: Array<{ id: string; row: { visitCount: number | null; lastVisitedAt: Date | null } }> = [];
  for (let i = 0; i < 10; i++) saved10.push({ id: linkIds[i], row: await saveVisit(linkIds[i]) });
  const tenVisits = ok(await buildPreloadDelta(db, USER, { schema: DELTA_SCHEMA_VERSION, tables: { links: { buckets: baseline } } }));
  rows.push({ scenario: "Delta after 10 visits", json: bytes(tenVisits), gzip: gz(tenVisits) });
  for (const { id, row } of saved10) await restoreVisit(id, row);

  // Delta after 1 rename.
  const renameId = linkIds[5];
  const [savedTitle] = await db.select({ title: links.title }).from(links).where(eq(links.id, renameId));
  await db.update(links).set({ title: "A brand new title after editing" }).where(eq(links.id, renameId));
  const oneRename = ok(await buildPreloadDelta(db, USER, { schema: DELTA_SCHEMA_VERSION, tables: { links: { buckets: baseline } } }));
  rows.push({ scenario: "Delta after 1 rename", json: bytes(oneRename), gzip: gz(oneRename) });
  await db.update(links).set({ title: savedTitle.title }).where(eq(links.id, renameId));

  // Extension full snapshot (links part), head and delta.
  const extRows = await db
    .select(extensionLinkRowShape)
    .from(links)
    .where(eq(links.userId, USER));
  const extLinks = extRows.map(toSyncLink);
  rows.push({ scenario: "Ext full /api/ext/sync (links)", json: bytes(extLinks), gzip: gz(extLinks) });

  const extMeta = await computeExtensionMeta(db, USER);
  const extHead = { schema: DELTA_SCHEMA_VERSION, token: extMeta.token };
  rows.push({ scenario: "Ext GET /api/ext/sync/head", json: bytes(extHead), gzip: gz(extHead) });

  const [savedTitle2] = await db.select({ title: links.title }).from(links).where(eq(links.id, renameId));
  await db.update(links).set({ title: "Another title after an extension edit" }).where(eq(links.id, renameId));
  const extDelta = ok(await buildExtensionDelta(db, USER, { schema: DELTA_SCHEMA_VERSION, buckets: extMeta.buckets }));
  rows.push({ scenario: "Ext delta after 1 change", json: bytes(extDelta), gzip: gz(extDelta) });
  await db.update(links).set({ title: savedTitle2.title }).where(eq(links.id, renameId));

  const baselineBytes = rows[0].json;
  process.stdout.write(`| Scenario | JSON bytes | vs old full | gzip bytes |\n`);
  process.stdout.write(`| --- | ---: | ---: | ---: |\n`);
  for (const row of rows) {
    const pct = baselineBytes ? `${((row.json / baselineBytes) * 100).toFixed(2)}%` : "-";
    process.stdout.write(`| ${row.scenario} | ${row.json.toLocaleString("en-US")} | ${pct} | ${row.gzip.toLocaleString("en-US")} |\n`);
  }
  process.stdout.write(`\nFixture: ${N_LINKS} links, ${N_LINK_FACETS} link_facets, ${N_FAVICONS} domain_favicons (1.6 KB favicon_data), ${N_FACETS} facets, ${N_COLLECTIONS} collections, 1 settings row.\n`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
