export async function register() {
  // instrumentation runs in BOTH the Node.js and Edge runtimes.
  // db.ts uses better-sqlite3 / path / process.cwd — Node-only. The dynamic
  // import inside the guard keeps it out of the Edge bundle entirely.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initializeDatabase } = await import("@/lib/db");
    initializeDatabase();
  }
}
