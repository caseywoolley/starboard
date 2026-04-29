import Database from "better-sqlite3";

export function initializeFTS(sqlite: Database.Database) {
  sqlite.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS links_fts USING fts5(
      title,
      description,
      extracted_content,
      content='links',
      content_rowid='rowid'
    );

    -- Keep FTS index in sync with links table
    CREATE TRIGGER IF NOT EXISTS links_fts_insert AFTER INSERT ON links BEGIN
      INSERT INTO links_fts(rowid, title, description, extracted_content)
      VALUES (NEW.rowid, NEW.title, NEW.description, NEW.extracted_content);
    END;

    CREATE TRIGGER IF NOT EXISTS links_fts_delete AFTER DELETE ON links BEGIN
      INSERT INTO links_fts(links_fts, rowid, title, description, extracted_content)
      VALUES ('delete', OLD.rowid, OLD.title, OLD.description, OLD.extracted_content);
    END;

    CREATE TRIGGER IF NOT EXISTS links_fts_update AFTER UPDATE ON links BEGIN
      INSERT INTO links_fts(links_fts, rowid, title, description, extracted_content)
      VALUES ('delete', OLD.rowid, OLD.title, OLD.description, OLD.extracted_content);
      INSERT INTO links_fts(rowid, title, description, extracted_content)
      VALUES (NEW.rowid, NEW.title, NEW.description, NEW.extracted_content);
    END;
  `);
}
