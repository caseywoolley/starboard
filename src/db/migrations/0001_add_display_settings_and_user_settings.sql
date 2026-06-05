ALTER TABLE smart_collections ADD COLUMN display_settings TEXT NOT NULL DEFAULT '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":false,"showRating":false,"showDates":false,"showVisitCount":false,"showSource":false}';--> statement-breakpoint
ALTER TABLE smart_collections ADD COLUMN layout_position TEXT;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS user_settings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  background_image TEXT,
  background_overlay_opacity INTEGER NOT NULL DEFAULT 40,
  grid_columns INTEGER NOT NULL DEFAULT 6,
  theme TEXT NOT NULL DEFAULT 'glass-dark',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS user_settings_user_id_idx ON user_settings (user_id);
