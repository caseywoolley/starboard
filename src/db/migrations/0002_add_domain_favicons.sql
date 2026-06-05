CREATE TABLE IF NOT EXISTS domain_favicons (
  domain TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  favicon_source TEXT NOT NULL DEFAULT 'default' CHECK (favicon_source IN ('default', 'custom')),
  favicon_data TEXT,
  last_fetched_at INTEGER,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS domain_favicons_user_id_idx ON domain_favicons (user_id);
