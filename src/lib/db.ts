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

initializeFTS(sqlite);

export const db = drizzle(sqlite, { schema });
