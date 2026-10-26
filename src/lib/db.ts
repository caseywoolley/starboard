import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { and, eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { valueInterfaces, valueInterfaceOptions } from "@/db/schema";
import { ensureSchema, type SqlRunner } from "@/lib/db-schema";

// ─────────────────────────────────────────────────────────────────────────────
// DURABLE POSTGRES SOURCE OF TRUTH
//
// Starboard is an instant, local-first UI (IndexedDB + localStorage + TanStack
// collections) but the durable source of truth for signed-in users is a cloud
// Postgres database (Neon or Vercel Postgres), reached over `DATABASE_URL`
// using the pure-JS `postgres` driver.
//
// Deployment model:
// - Vercel: NODE routes run in the Node runtime. `DATABASE_URL` is required.
// - Local `next dev`: point `DATABASE_URL` at Neon or a local Postgres.
//   There is deliberately NO sqlite file fallback anymore — it was the wrong
//   tool for Vercel + instant UI, and keeping it meant maintaining a second
//   schema, driver, and migration path.
//
// The connection is cached on globalThis so Next HMR / Turbopack module
// re-evaluations reuse the same pool. `postgres()` only opens a socket on the
// first query, so importing this module is side-effect free.
// ─────────────────────────────────────────────────────────────────────────────

// Module-cached connection handles. Next.js HMR / Turbopack re-evaluates
// modules, so we stash the connection on globalThis to reuse a single pool.
interface StarboardGlobals {
  __starboard_db?: StarboardDb;
  __starboard_pg?: Sql;
  __starboard_db_ready?: Promise<void>;
}

const g = globalThis as typeof globalThis & StarboardGlobals;

export type StarboardDb = PostgresJsDatabase<typeof schema>;

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "[db] DATABASE_URL is not set. Point it at a Neon (or Vercel) Postgres connection string — see README Setup."
    );
  }
  return url;
}

function getDb(): StarboardDb {
  if (!g.__starboard_db) {
    // Close idle sockets so a frozen/recycled serverless instance doesn't keep a
    // session parked on the server indefinitely.
    const client = postgres(databaseUrl(), { max: 2, idle_timeout: 20, max_lifetime: 60 * 30, connect_timeout: 10 });
    g.__starboard_db = drizzle(client, { schema });
    g.__starboard_pg = client;
  }
  return g.__starboard_db;
}

function getPg(): Sql {
  getDb();
  return g.__starboard_pg!;
}

// Lazy proxy: the first real query opens the connection. Importing this module
// must never connect (build / typecheck / tests run without DATABASE_URL).
export const db: StarboardDb = new Proxy({} as StarboardDb, {
  get(_target, prop) {
    return Reflect.get(getDb(), prop);
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// RESILIENT DATABASE INITIALIZATION
//
// Runs once per process. The catalog is checked first and DDL only runs for
// objects that are missing (see db-schema.ts), so a freshly-created Neon
// database boots the app without a separate migration step, while an
// up-to-date one takes no table locks. Committed Drizzle migrations under
// src/db/migrations remain the canonical schema record (`npm run db:migrate`).
// ─────────────────────────────────────────────────────────────────────────────

export const bootstrapStatements: string[] = [
  `CREATE TABLE IF NOT EXISTS links (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    original_title TEXT,
    description TEXT,
    favicon_url TEXT,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_visited_at TIMESTAMPTZ,
    last_modified_at TIMESTAMPTZ,
    visit_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL,
    extracted_content TEXT,
    is_public BOOLEAN NOT NULL DEFAULT false
  )`,
  `CREATE TABLE IF NOT EXISTS facet_definitions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    default_value_interface_id TEXT,
    color TEXT,
    icon TEXT,
    description TEXT,
    is_public BOOLEAN NOT NULL DEFAULT false,
    use_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS value_interfaces (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    is_public BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS value_interface_options (
    id TEXT PRIMARY KEY,
    value_interface_id TEXT NOT NULL REFERENCES value_interfaces(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    icon TEXT NOT NULL,
    value INTEGER NOT NULL,
    sort_order INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS link_facets (
    id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    facet_definition_id TEXT NOT NULL REFERENCES facet_definitions(id),
    user_id TEXT NOT NULL,
    value_interface_id TEXT REFERENCES value_interfaces(id),
    numeric_value INTEGER,
    text_content TEXT,
    target_link_id TEXT REFERENCES links(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS smart_collections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    filter_rules JSONB NOT NULL,
    display_settings JSONB NOT NULL DEFAULT '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false,"showTags":true}'::jsonb,
    layout_position JSONB,
    include_following BOOLEAN NOT NULL DEFAULT false,
    is_pinned BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    background_image TEXT,
    background_overlay_opacity INTEGER NOT NULL DEFAULT 0,
    background_blur INTEGER NOT NULL DEFAULT 0,
    background_tint_color TEXT,
    background_tint_strength INTEGER NOT NULL DEFAULT 0,
    grid_columns INTEGER NOT NULL DEFAULT 6,
    theme TEXT NOT NULL DEFAULT 'glass-dark',
    glass_opacity INTEGER NOT NULL DEFAULT 75,
    glass_blur INTEGER NOT NULL DEFAULT 20,
    glass_shadow INTEGER NOT NULL DEFAULT 30,
    density INTEGER NOT NULL DEFAULT 2,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS curated_collections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    cover_image TEXT,
    is_public BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS curated_collection_items (
    id TEXT PRIMARY KEY,
    collection_id TEXT NOT NULL REFERENCES curated_collections(id) ON DELETE CASCADE,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL,
    note TEXT,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS domain_favicons (
    domain TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    favicon_source TEXT NOT NULL DEFAULT 'default',
    favicon_data TEXT,
    last_fetched_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS user_following (
    id TEXT PRIMARY KEY,
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    filter_by_facets JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  // Safe column additions for schema drift (idempotent).
  `CREATE TABLE IF NOT EXISTS extension_pairings (
    id TEXT PRIMARY KEY,
    device_code_hash TEXT NOT NULL,
    user_code TEXT NOT NULL,
    device_name TEXT NOT NULL,
    user_id TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    approved_at TIMESTAMPTZ,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS extension_devices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
  )`,
  `CREATE TABLE IF NOT EXISTS bookmark_mappings (
    device_id TEXT NOT NULL,
    browser_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    link_id TEXT NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS extension_pairings_device_code_idx ON extension_pairings (device_code_hash)',
  'CREATE INDEX IF NOT EXISTS extension_pairings_user_code_idx ON extension_pairings (user_code)',
  'CREATE UNIQUE INDEX IF NOT EXISTS extension_devices_token_idx ON extension_devices (token_hash)',
  'CREATE INDEX IF NOT EXISTS extension_devices_user_idx ON extension_devices (user_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS bookmark_mappings_pk ON bookmark_mappings (device_id, browser_id)',
  'CREATE INDEX IF NOT EXISTS bookmark_mappings_link_idx ON bookmark_mappings (link_id)',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS original_title TEXT',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS description TEXT',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS favicon_url TEXT',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS last_visited_at TIMESTAMPTZ',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS last_modified_at TIMESTAMPTZ',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS visit_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS extracted_content TEXT',
  'ALTER TABLE links ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE facet_definitions ADD COLUMN IF NOT EXISTS default_value_interface_id TEXT',
  'ALTER TABLE facet_definitions ADD COLUMN IF NOT EXISTS color TEXT',
  'ALTER TABLE facet_definitions ADD COLUMN IF NOT EXISTS icon TEXT',
  'ALTER TABLE facet_definitions ADD COLUMN IF NOT EXISTS description TEXT',
  'ALTER TABLE facet_definitions ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE facet_definitions ADD COLUMN IF NOT EXISTS use_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE link_facets ADD COLUMN IF NOT EXISTS value_interface_id TEXT',
  'ALTER TABLE link_facets ADD COLUMN IF NOT EXISTS numeric_value INTEGER',
  'ALTER TABLE link_facets ADD COLUMN IF NOT EXISTS text_content TEXT',
  'ALTER TABLE link_facets ADD COLUMN IF NOT EXISTS target_link_id TEXT',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS description TEXT',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS include_following BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS display_settings JSONB NOT NULL DEFAULT \'{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false,"showTags":true}\'::jsonb',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS layout_position JSONB',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS omnibar_tokens JSONB NOT NULL DEFAULT \'[]\'::jsonb',
  'ALTER TABLE smart_collections ADD COLUMN IF NOT EXISTS dashboard_id TEXT',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS dashboards JSONB',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS background_image TEXT',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS background_overlay_opacity INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS background_blur INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS background_tint_color TEXT',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS background_tint_strength INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS grid_columns INTEGER NOT NULL DEFAULT 6',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS theme TEXT NOT NULL DEFAULT \'glass-dark\'',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS glass_opacity INTEGER NOT NULL DEFAULT 75',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS glass_blur INTEGER NOT NULL DEFAULT 20',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS glass_shadow INTEGER NOT NULL DEFAULT 30',
  'ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS density INTEGER NOT NULL DEFAULT 2',
  'ALTER TABLE domain_favicons ADD COLUMN IF NOT EXISTS favicon_source TEXT NOT NULL DEFAULT \'default\'',
  'ALTER TABLE domain_favicons ADD COLUMN IF NOT EXISTS favicon_data TEXT',
  'ALTER TABLE domain_favicons ADD COLUMN IF NOT EXISTS last_fetched_at TIMESTAMPTZ',
  // Safe indexes
  'CREATE UNIQUE INDEX IF NOT EXISTS links_user_url_idx ON links (user_id, url)',
  'CREATE INDEX IF NOT EXISTS links_user_id_idx ON links (user_id)',
  'CREATE INDEX IF NOT EXISTS links_captured_at_idx ON links (captured_at)',
  'CREATE UNIQUE INDEX IF NOT EXISTS facet_defs_user_name_idx ON facet_definitions (user_id, name)',
  'CREATE INDEX IF NOT EXISTS facet_defs_user_id_idx ON facet_definitions (user_id)',
  'CREATE INDEX IF NOT EXISTS value_interfaces_user_id_idx ON value_interfaces (user_id)',
  'CREATE INDEX IF NOT EXISTS vi_options_interface_idx ON value_interface_options (value_interface_id)',
  'CREATE INDEX IF NOT EXISTS link_facets_link_idx ON link_facets (link_id)',
  'CREATE INDEX IF NOT EXISTS link_facets_user_idx ON link_facets (user_id)',
  'CREATE INDEX IF NOT EXISTS link_facets_facet_def_idx ON link_facets (facet_definition_id)',
  'CREATE INDEX IF NOT EXISTS link_facets_target_link_idx ON link_facets (target_link_id)',
  'CREATE INDEX IF NOT EXISTS smart_collections_user_id_idx ON smart_collections (user_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS user_settings_user_id_idx ON user_settings (user_id)',
  'CREATE INDEX IF NOT EXISTS curated_collections_user_id_idx ON curated_collections (user_id)',
  'CREATE INDEX IF NOT EXISTS curated_items_collection_idx ON curated_collection_items (collection_id)',
  'CREATE INDEX IF NOT EXISTS curated_items_link_idx ON curated_collection_items (link_id)',
  'CREATE INDEX IF NOT EXISTS domain_favicons_user_id_idx ON domain_favicons (user_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS user_following_pair_idx ON user_following (follower_id, following_id)',
  'CREATE INDEX IF NOT EXISTS user_following_follower_idx ON user_following (follower_id)',
  'CREATE INDEX IF NOT EXISTS user_following_following_idx ON user_following (following_id)',
];

// One tag / rating row per (link, facet). Link-to-link facets (target_link_id)
// may repeat. Best-effort: if old data already holds a duplicate the index is
// skipped with a warning instead of failing boot (imports dedupe in code too).
export const uniqueFacetIndexStatement =
  'CREATE UNIQUE INDEX IF NOT EXISTS link_facets_link_facet_uniq ON link_facets (link_id, facet_definition_id) WHERE target_link_id IS NULL';

export const SYSTEM_USER_ID = "system";

const DEFAULT_INTERFACES: {
  name: string;
  options: { label: string; icon: string; value: number; sortOrder: number }[];
}[] = [
  {
    name: "5-Star Rating",
    options: [
      { label: "1 star", icon: "★", value: 20, sortOrder: 1 },
      { label: "2 stars", icon: "★★", value: 40, sortOrder: 2 },
      { label: "3 stars", icon: "★★★", value: 60, sortOrder: 3 },
      { label: "4 stars", icon: "★★★★", value: 80, sortOrder: 4 },
      { label: "5 stars", icon: "★★★★★", value: 100, sortOrder: 5 },
    ],
  },
  {
    name: "Thumbs Up/Down",
    options: [
      { label: "Thumbs down", icon: "👎", value: -100, sortOrder: 1 },
      { label: "Thumbs up", icon: "👍", value: 100, sortOrder: 2 },
    ],
  },
  {
    name: "Heart Toggle",
    options: [
      { label: "Not hearted", icon: "🫰", value: 0, sortOrder: 1 },
      { label: "Hearted", icon: "❤️", value: 100, sortOrder: 2 },
    ],
  },
];

// Seed shared (public) value interfaces for the system user. Idempotent —
// inserts only the interfaces that don't exist yet for the system user.
async function seedSystemInterfaces(driver: StarboardDb) {
  for (const iface of DEFAULT_INTERFACES) {
    const existing = await driver
      .select({ id: valueInterfaces.id })
      .from(valueInterfaces)
      .where(and(eq(valueInterfaces.userId, SYSTEM_USER_ID), eq(valueInterfaces.name, iface.name)))
      .execute().then((rows) => rows[0]);

    if (existing) continue;

    const created = await driver
      .insert(valueInterfaces)
      .values({ userId: SYSTEM_USER_ID, name: iface.name, isPublic: true })
      .returning({ id: valueInterfaces.id })
      .execute().then((rows) => rows[0]);

    for (const opt of iface.options) {
      await driver.insert(valueInterfaceOptions).values({
        valueInterfaceId: created.id,
        ...opt,
      }).execute();
    }
  }
}

function postgresRunner(pg: Sql): SqlRunner {
  return {
    query: (text) => pg.unsafe(text) as never,
    transaction: (fn) => pg.begin((tx) => fn({ query: (text) => tx.unsafe(text) as never })) as never,
  };
}

export async function initializeDatabase(): Promise<void> {
  if (g.__starboard_db_ready) return g.__starboard_db_ready;

  g.__starboard_db_ready = (async () => {
    const driver = getDb();
    const result = await ensureSchema(postgresRunner(getPg()), bootstrapStatements, [uniqueFacetIndexStatement]);
    if (result.status === "applied") console.log(`[db] applied ${result.applied.length} schema statement(s)`);
    else if (result.status === "busy") console.warn("[db] another instance holds the schema lock; serving without waiting");
    else if (result.status !== "present") {
      // Keep serving: existing tables work, and the next process start retries.
      console.error(`[db] schema update ${result.status === "timeout" ? "timed out waiting for a lock" : "failed"}; will retry on next start:`, result.error);
    }
    try {
      await seedSystemInterfaces(driver);
    } catch (err) {
      console.warn("[db] system value interfaces not seeded yet:", err);
    }
  })().catch((err) => {
    g.__starboard_db_ready = undefined;
    console.error("[db] initializeDatabase failed (is DATABASE_URL set and reachable?):", err);
    throw err;
  });

  return g.__starboard_db_ready;
}
