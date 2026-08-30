// Manual seed for the durable Postgres database.
//
// Starboard's shared "system" value interfaces (5-Star Rating, Thumbs Up/Down,
// Heart Toggle) are seeded automatically and idempotently by initializeDatabase()
// in src/lib/db.ts on every boot, so this script is optional — it exists for
// environments where you want to force the seed (or re-run it) explicitly.
//
// Run with: npm run db:seed   (requires DATABASE_URL to be set)

import { initializeDatabase } from "@/lib/db";

async function main() {
  await initializeDatabase();
  console.log("Seed complete. System value interfaces are present in the database.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});