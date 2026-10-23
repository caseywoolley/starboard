import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { bootstrapStatements, uniqueFacetIndexStatement, type StarboardDb } from "@/lib/db";
import { importStarmarks } from "@/lib/import-starmarks";

const STARMARKS = 4700;
const TAGS = 243;
const COLLECTIONS = 7;

/** A synthetic export shaped like a real ~3 MB Starmarks backup. */
function generateExport() {
  const tags = Array.from({ length: TAGS }, (_, i) => ({ id: i + 1, name: `tag-${i + 1}` }));
  const starmarks = Array.from({ length: STARMARKS }, (_, i) => ({
    id: i + 1,
    url: `https://site-${i % 900}.example.com/articles/${i}?ref=starmarks`,
    title: `Article number ${i} about something worth reading later`,
    noteText: i % 5 === 0 ? `A note for article ${i}` : "",
    rating: i % 6,
    dateAdded: 1_700_000_000_000 + i * 60_000,
    lastVisited: i % 3 === 0 ? 1_710_000_000_000 + i : 0,
    lastModified: 0,
    visitCount: i % 11,
    tags: i % 10 === 0 ? [`inline-${(i / 10) % 4}`] : [],
  }));
  starmarks.push({ ...starmarks[0], id: STARMARKS + 1, url: "chrome-extension://abc/page.html" });
  const starmarkTags: Array<{ id: number; tagId: number; starmarkId: number }> = [];
  for (let i = 0; i < STARMARKS; i++) {
    const n = 1 + (i % 3); // ~7,800 tag links overall
    for (let k = 0; k < n && starmarkTags.length < 7800; k++) {
      starmarkTags.push({ id: starmarkTags.length + 1, tagId: ((i * 7 + k * 31) % TAGS) + 1, starmarkId: i + 1 });
    }
  }
  const collections = Array.from({ length: COLLECTIONS }, (_, i) => ({
    id: i + 1,
    name: `Collection ${i + 1}`,
    tags: [i + 1],
    rating: i === 0 ? { start: 4, end: 5 } : undefined,
    sortBy: "dateAdded",
    sortOrder: "desc",
  }));
  return JSON.stringify({
    data: {
      data: [
        { tableName: "starmarks", rows: starmarks },
        { tableName: "tags", rows: tags },
        { tableName: "starmarkTags", rows: starmarkTags },
        { tableName: "collections", rows: collections },
      ],
    },
  });
}

let db: StarboardDb;
let queries = 0;
const exportJson = generateExport();

beforeAll(async () => {
  const client = new PGlite();
  for (const stmt of [...bootstrapStatements, uniqueFacetIndexStatement]) await client.exec(stmt);
  db = drizzle(client, { schema, logger: { logQuery: () => { queries++; } } }) as unknown as StarboardDb;
}, 60_000);

const count = async (table: string) =>
  Number(((await db.execute(sql.raw(`select count(*)::int as n from ${table}`))) as unknown as { rows: Array<{ n: number }> }).rows[0].n);

describe("importStarmarks (bulk)", () => {
  it("imports a ~4,700 item export in a small, bounded number of queries", async () => {
    queries = 0;
    const started = performance.now();
    const result = await importStarmarks(exportJson, "user-1", db);
    const ms = performance.now() - started;

    expect(result.errors).toEqual([]);
    expect(result.linksImported).toBe(STARMARKS);
    expect(result.linksSkipped).toBe(1);
    expect(result.collectionsImported).toBe(COLLECTIONS);
    expect(result.tagFacetsCreated).toBe(TAGS + 4);
    expect(queries).toBeLessThan(100);

    expect(await count("links")).toBe(STARMARKS);
    expect(await count("smart_collections")).toBe(COLLECTIONS);
    const rated = Math.floor(STARMARKS / 6) * 5 + (STARMARKS % 6 > 0 ? STARMARKS % 6 - 1 : 0);
    expect(result.ratingFacetsCreated).toBe(rated);
    expect(await count("link_facets")).toBe(result.ratingFacetsCreated + result.tagsAttached);
    console.log(`[import test] ${STARMARKS} starmarks, ${queries} queries, ${Math.round(ms)} ms (PGlite)`);
  }, 60_000);

  it("is idempotent: a re-run adds nothing and fills gaps left by a partial import", async () => {
    const before = await count("link_facets");
    // Simulate a partial earlier run: some tag rows and a link went missing.
    await db.execute(sql.raw(`delete from link_facets where ctid in (select ctid from link_facets limit 500)`));
    await db.execute(sql.raw(`delete from links where id in (select id from links order by url limit 1)`));

    queries = 0;
    const result = await importStarmarks(exportJson, "user-1", db);
    expect(result.errors).toEqual([]);
    expect(result.linksImported).toBe(1);
    expect(result.collectionsImported).toBe(0);
    expect(result.collectionsSkipped).toBe(COLLECTIONS);
    expect(queries).toBeLessThan(100);
    expect(await count("links")).toBe(STARMARKS);
    expect(await count("link_facets")).toBe(before);

    const dupes = (await db.execute(sql.raw(
      `select count(*)::int as n from (select link_id, facet_definition_id from link_facets group by 1, 2 having count(*) > 1) d`,
    ))) as unknown as { rows: Array<{ n: number }> };
    expect(dupes.rows[0].n).toBe(0);
  }, 60_000);
});
