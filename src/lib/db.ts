import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import * as schema from "@/db/schema";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { initializeFTS } from "@/db/fts";
import path from "path";
import fs from "fs";

function getDatabasePath(): string {
  // Vercel serverless functions have a read-only filesystem except /tmp.
  // The persistent data/ dir is not writable there, so use an ephemeral
  // /tmp DB for the preview surface. Locally, keep data/starboard.db.
  if (process.env.VERCEL === "1") {
    return path.join("/tmp", "starboard.db");
  }
  const dir = path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "starboard.db");
}

// Cache the SQLite connection on globalThis so Next.js HMR / Turbopack
// module re-evaluations reuse the same connection instead of opening
// competing WAL-mode connections that can't see each other's writes.
const g = globalThis as any;
if (!g.__starboard_sqlite) {
  g.__starboard_sqlite = new Database(getDatabasePath());
  g.__starboard_sqlite.pragma("journal_mode = WAL");
  g.__starboard_sqlite.pragma("foreign_keys = ON");
}
const sqlite: InstanceType<typeof Database> = g.__starboard_sqlite;

// ─────────────────────────────────────────────────────────────────────────────
// PROPER, RESILIENT DATABASE INITIALIZATION
//
// Design goals:
// - "nuke the DB and restart" is a first-class supported dev workflow
// - Schema changes are managed through Drizzle migrations (not ad-hoc ALTERs)
// - The app never hard-crashes on a fresh or partially-migrated database
// - FTS and other dependent features only initialize after the schema is ready
// - First paint remains fast via localStorage / IndexedDB cache (local-first)
//
// This replaces the previous collection of scattered ALTER TABLE hacks.
// ─────────────────────────────────────────────────────────────────────────────

export function initializeDatabase() {
  // 1. Run Drizzle migrations (this is the correct, maintainable way)
  //    On a fresh DB this will create all tables from the current schema.
  //    On an existing DB it will apply only pending migrations.
  //    We temporarily disable FK checks because migration 0000 creates tables
  //    in alphabetical order, which means FK targets may not exist yet.
  try {
    sqlite.pragma("foreign_keys = OFF");
    migrate(drizzle(sqlite, { schema }), {
      migrationsFolder: path.join(process.cwd(), "src/db/migrations"),
    });
    console.log("[db] Drizzle migrations applied successfully");
  } catch (err) {
    // If migrations folder is empty or this is the very first run, that's okay.
    // The fallback below will ensure basic tables exist.
    console.warn("[db] Drizzle migrate warning (this is often fine on first run):", (err as Error).message);
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }

  // 2. Safety net: ensure critical tables exist even if migrations haven't been generated yet.
  //    This makes a completely empty DB bootable without manual intervention.
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      url TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      favicon_url TEXT,
      captured_at INTEGER NOT NULL DEFAULT (unixepoch()),
      last_visited_at INTEGER,
      last_modified_at INTEGER,
      visit_count INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL,
      extracted_content TEXT,
      is_public INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      background_image TEXT,
      background_overlay_opacity INTEGER NOT NULL DEFAULT 0,
      background_blur INTEGER NOT NULL DEFAULT 0,
      grid_columns INTEGER NOT NULL DEFAULT 6,
      theme TEXT NOT NULL DEFAULT 'glass-dark',
      glass_opacity INTEGER NOT NULL DEFAULT 75,
      glass_blur INTEGER NOT NULL DEFAULT 20,
      glass_shadow INTEGER NOT NULL DEFAULT 30,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS smart_collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      filter_rules TEXT NOT NULL,
      display_settings TEXT NOT NULL,
      layout_position TEXT,
      include_following INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS facet_definitions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      default_value_interface_id TEXT,
      color TEXT,
      icon TEXT,
      description TEXT,
      is_public INTEGER NOT NULL DEFAULT 0,
      use_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS link_facets (
      id TEXT PRIMARY KEY,
      link_id TEXT NOT NULL,
      facet_definition_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      value_interface_id TEXT,
      numeric_value INTEGER,
      text_content TEXT,
      target_link_id TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS domain_favicons (
      domain TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      favicon_source TEXT NOT NULL DEFAULT 'default',
      favicon_data TEXT,
      last_fetched_at INTEGER,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `);

  // 2b. Safe column additions for schema drift.
  //     If a table was created by an older safety net or a partial migration,
  //     it may be missing columns that the Drizzle schema now expects.
  //     ALTER TABLE ADD COLUMN throws if the column already exists — we catch and ignore.
  //     This list must cover EVERY column in schema.ts for EVERY table.
  const safeColumns: [table: string, column: string, definition: string][] = [
    // --- links ---
    ["links", "description", "TEXT"],
    ["links", "favicon_url", "TEXT"],
    ["links", "last_visited_at", "INTEGER"],
    ["links", "last_modified_at", "INTEGER"],
    ["links", "visit_count", "INTEGER NOT NULL DEFAULT 0"],
    ["links", "extracted_content", "TEXT"],
    ["links", "original_title", "TEXT"],
    ["links", "is_public", "INTEGER NOT NULL DEFAULT 0"],
    // --- facet_definitions ---
    ["facet_definitions", "default_value_interface_id", "TEXT"],
    ["facet_definitions", "color", "TEXT"],
    ["facet_definitions", "icon", "TEXT"],
    ["facet_definitions", "description", "TEXT"],
    ["facet_definitions", "is_public", "INTEGER NOT NULL DEFAULT 0"],
    ["facet_definitions", "use_count", "INTEGER NOT NULL DEFAULT 0"],
    // --- link_facets ---
    ["link_facets", "value_interface_id", "TEXT"],
    ["link_facets", "numeric_value", "INTEGER"],
    ["link_facets", "text_content", "TEXT"],
    ["link_facets", "target_link_id", "TEXT"],
    // --- smart_collections ---
    ["smart_collections", "description", "TEXT"],
    ["smart_collections", "include_following", "INTEGER NOT NULL DEFAULT 0"],
    ["smart_collections", "is_pinned", "INTEGER NOT NULL DEFAULT 0"],
    ["smart_collections", "display_settings", `TEXT NOT NULL DEFAULT '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false,"showTags":true}'`],
    ["smart_collections", "layout_position", "TEXT"],
    ["smart_collections", "omnibar_tokens", "TEXT NOT NULL DEFAULT '[]'"],
    // --- user_settings ---
    ["user_settings", "background_image", "TEXT"],
    ["user_settings", "background_overlay_opacity", "INTEGER NOT NULL DEFAULT 0"],
    ["user_settings", "background_blur", "INTEGER NOT NULL DEFAULT 0"],
    ["user_settings", "grid_columns", "INTEGER NOT NULL DEFAULT 6"],
    ["user_settings", "theme", "TEXT NOT NULL DEFAULT 'glass-dark'"],
    ["user_settings", "glass_opacity", "INTEGER NOT NULL DEFAULT 75"],
    ["user_settings", "glass_blur", "INTEGER NOT NULL DEFAULT 20"],
    ["user_settings", "glass_shadow", "INTEGER NOT NULL DEFAULT 30"],
    // --- domain_favicons ---
    ["domain_favicons", "favicon_source", "TEXT NOT NULL DEFAULT 'default'"],
    ["domain_favicons", "favicon_data", "TEXT"],
    ["domain_favicons", "last_fetched_at", "INTEGER"],
  ];
  for (const [table, column, def] of safeColumns) {
    try {
      sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
      console.log(`[db] Added missing column: ${table}.${column}`);
    } catch {
      // Column already exists — expected, ignore
    }
  }

  // 3. Safe indexes
  const safeIndexes = [
    "CREATE INDEX IF NOT EXISTS links_user_id_idx ON links (user_id)",
    "CREATE INDEX IF NOT EXISTS links_captured_at_idx ON links (captured_at)",
    "CREATE UNIQUE INDEX IF NOT EXISTS links_user_url_idx ON links (user_id, url)",
    "CREATE INDEX IF NOT EXISTS smart_collections_user_id_idx ON smart_collections (user_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS user_settings_user_id_idx ON user_settings (user_id)",
    "CREATE INDEX IF NOT EXISTS domain_favicons_user_id_idx ON domain_favicons (user_id)",
  ];
  for (const stmt of safeIndexes) {
    try { sqlite.exec(stmt); } catch {}
  }

  // 4. FTS (only after we know the links table exists)
  try {
    initializeFTS(sqlite);
  } catch (e) {
    console.warn("[db] FTS initialization warning:", (e as Error).message);
  }
}

if (!g.__starboard_drizzle) {
  g.__starboard_drizzle = drizzle(sqlite, { schema });
}

export const db: ReturnType<typeof drizzle> = g.__starboard_drizzle;
