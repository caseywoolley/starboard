import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import * as schema from "@/db/schema";
import { initializeFTS } from "@/db/fts";

const sqlite = new Database("data/starboard.db");
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

// Ensure new columns exist (safe to run even if columns already exist)
try { sqlite.exec("ALTER TABLE user_settings ADD COLUMN glass_opacity INTEGER NOT NULL DEFAULT 75"); } catch {}
try { sqlite.exec("ALTER TABLE user_settings ADD COLUMN glass_blur INTEGER NOT NULL DEFAULT 20"); } catch {}
try { sqlite.exec("ALTER TABLE user_settings ADD COLUMN glass_shadow INTEGER NOT NULL DEFAULT 30"); } catch {}

// Ensure domain_favicons table exists
sqlite.exec(`CREATE TABLE IF NOT EXISTS domain_favicons (
  domain TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  favicon_source TEXT NOT NULL DEFAULT 'default' CHECK (favicon_source IN ('default', 'custom')),
  favicon_data TEXT,
  last_fetched_at INTEGER,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
)`);
try { sqlite.exec("CREATE INDEX IF NOT EXISTS domain_favicons_user_id_idx ON domain_favicons (user_id)"); } catch {}
try { sqlite.exec("ALTER TABLE domain_favicons ADD COLUMN favicon_data TEXT"); } catch {}

initializeFTS(sqlite);

export const db = drizzle(sqlite, { schema });
