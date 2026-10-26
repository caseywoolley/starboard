import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    // `drizzle-kit generate` doesn't connect, but `db:migrate`/`db:push` do —
    // point DATABASE_URL at your Neon (or local) Postgres.
    url: process.env.DATABASE_URL ?? "postgres://localhost:5432/starboard",
  },
});