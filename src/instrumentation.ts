export async function register() {
  // instrumentation runs in BOTH the Node.js and Edge runtimes.
  // db.ts uses postgres / process.env — Node-only. The dynamic import inside
  // the guard keeps it out of the Edge bundle entirely.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { initializeDatabase } = await import("@/lib/db");
      await initializeDatabase();
    } catch (e) {
      // Without DATABASE_URL (local compile/test) we still want the app to
      // boot so tsc / build / local UI can run; real queries will error with
      // a clear message. On a misconfigured deploy this logs loudly.
      console.error("[instrumentation] database init skipped:", e);
    }
  }
}