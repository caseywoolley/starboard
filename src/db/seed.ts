import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { valueInterfaces, valueInterfaceOptions } from "./schema";
import { initializeFTS } from "./fts";

const SYSTEM_USER_ID = "system";

const sqlite = new Database("data/starboard.db");
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

const db = drizzle(sqlite);

migrate(db, { migrationsFolder: "src/db/migrations" });
initializeFTS(sqlite);

const defaultInterfaces = [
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
      { label: "Thumbs down", icon: "\u{1F44E}", value: -100, sortOrder: 1 },
      { label: "Thumbs up", icon: "\u{1F44D}", value: 100, sortOrder: 2 },
    ],
  },
  {
    name: "Heart Toggle",
    options: [
      { label: "Not hearted", icon: "\u{1F90D}", value: 0, sortOrder: 1 },
      { label: "Hearted", icon: "\u{2764}\u{FE0F}", value: 100, sortOrder: 2 },
    ],
  },
];

console.log("Running migrations...");
console.log("Seeding default value interfaces...");

for (const iface of defaultInterfaces) {
  const rows = db
    .insert(valueInterfaces)
    .values({
      userId: SYSTEM_USER_ID,
      name: iface.name,
      isPublic: true,
    })
    .returning()
    .all();

  const inserted = rows[0];

  for (const opt of iface.options) {
    db.insert(valueInterfaceOptions)
      .values({
        valueInterfaceId: inserted.id,
        ...opt,
      })
      .run();
  }

  console.log(`  Created: ${iface.name} (${iface.options.length} options)`);
}

console.log("Seed complete.");
