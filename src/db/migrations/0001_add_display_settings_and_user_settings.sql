-- Add displaySettings and layoutPosition to smart_collections
ALTER TABLE smart_collections ADD COLUMN display_settings TEXT NOT NULL DEFAULT '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":false,"showRating":false,"showDates":false,"showVisitCount":false,"showSource":false}';
ALTER TABLE smart_collections ADD COLUMN layout_position TEXT;

-- Remove sort_by column (now embedded in filterRules JSON)
-- SQLite doesn't support DROP COLUMN in older versions, but modern SQLite (3.35+) does.
-- We'll leave it for compatibility — it's simply unused.

-- Create user_settings table
CREATE TABLE IF NOT EXISTS user_settings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  background_image TEXT,
  background_overlay_opacity INTEGER NOT NULL DEFAULT 40,
  grid_columns INTEGER NOT NULL DEFAULT 6,
  theme TEXT NOT NULL DEFAULT 'glass-dark',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE UNIQUE INDEX IF NOT EXISTS user_settings_user_id_idx ON user_settings (user_id);
