import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { bootstrapStatements, uniqueFacetIndexStatement } from "@/lib/db";
import { ensureSchema, schemaObjectOf, type SqlRunner } from "@/lib/db-schema";

const DDL = /^\s*(CREATE|ALTER|DROP)\b/i;

function pgliteRunner(client: PGlite, log: string[] = []): SqlRunner {
  const q = (exec: { query: PGlite["query"] }) => async <T,>(text: string) => {
    log.push(text);
    return (await exec.query(text)).rows as T[];
  };
  return {
    query: q(client),
    transaction: (fn) => {
      log.push("BEGIN");
      return client.transaction((tx) => fn({ query: q(tx as unknown as { query: PGlite["query"] }) }));
    },
  };
}

describe("ensureSchema", () => {
  it("maps every bootstrap statement to a catalog check", () => {
    for (const stmt of [...bootstrapStatements, uniqueFacetIndexStatement]) expect(() => schemaObjectOf(stmt)).not.toThrow();
  });

  it("creates a fresh schema, then skips all DDL and never opens a transaction once the catalog shows it's present", async () => {
    const client = new PGlite();
    const first = await ensureSchema(pgliteRunner(client), bootstrapStatements, [uniqueFacetIndexStatement]);
    expect(first.status).toBe("applied");

    const log: string[] = [];
    const second = await ensureSchema(pgliteRunner(client, log), bootstrapStatements, [uniqueFacetIndexStatement]);
    expect(second).toEqual({ status: "present" });
    expect(log.filter((s) => DDL.test(s))).toEqual([]);
    expect(log).not.toContain("BEGIN");
    expect(log.some((s) => /lock_timeout|advisory/.test(s))).toBe(false);
    expect(log.length).toBeGreaterThan(0);
  }, 60_000);

  it("runs only the missing statement, guarded by lock_timeout and the advisory lock", async () => {
    const client = new PGlite();
    await ensureSchema(pgliteRunner(client), bootstrapStatements);
    await client.exec("ALTER TABLE domain_favicons DROP COLUMN last_fetched_at");

    const log: string[] = [];
    const result = await ensureSchema(pgliteRunner(client, log), bootstrapStatements);
    expect(result).toEqual({ status: "applied", applied: ["ALTER TABLE domain_favicons ADD COLUMN IF NOT EXISTS last_fetched_at TIMESTAMPTZ"] });
    const begin = log.indexOf("BEGIN");
    expect(log.slice(0, begin).every((s) => /information_schema|pg_indexes/.test(s))).toBe(true);
    const ddlIndex = log.findIndex((s) => DDL.test(s));
    expect(log.slice(begin, ddlIndex).join("\n")).toMatch(
      /BEGIN\nSET LOCAL lock_timeout = '3s'\nSET LOCAL statement_timeout = '20s'\nSET LOCAL idle_in_transaction_session_timeout = '5s'\nSELECT pg_try_advisory_xact_lock/,
    );
  }, 60_000);

  it("runs the catalog check in autocommit, outside any transaction", async () => {
    const autocommit: string[] = [];
    const runner: SqlRunner = {
      query: async <T,>(text: string) => {
        autocommit.push(text);
        return (/information_schema\.tables/.test(text) ? [{ name: "links" }] : []) as T[];
      },
      transaction: async () => {
        throw new Error("no transaction expected when the schema is present");
      },
    };
    expect(await ensureSchema(runner, ["CREATE TABLE IF NOT EXISTS links (id TEXT)"])).toEqual({ status: "present" });
    expect(autocommit).toHaveLength(3);
  });

  it("returns promptly on a lock timeout instead of hanging", async () => {
    const lockTimeout = Object.assign(new Error("canceling statement due to lock timeout"), { code: "55P03" });
    const runner: SqlRunner = {
      query: async () => [],
      transaction: async (fn) =>
        fn({
          query: async <T,>(text: string) => {
            if (DDL.test(text)) throw lockTimeout;
            if (/advisory/.test(text)) return [{ locked: true }] as T[];
            return [] as T[];
          },
        }),
    };
    const started = Date.now();
    const result = await ensureSchema(runner, ["ALTER TABLE domain_favicons ADD COLUMN IF NOT EXISTS favicon_data TEXT"]);
    expect(result.status).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("skips DDL when another instance holds the schema lock", async () => {
    const runner: SqlRunner = {
      query: async () => [],
      transaction: async (fn) => fn({ query: async <T,>(text: string) => (/advisory/.test(text) ? [{ locked: false }] : []) as T[] }),
    };
    expect(await ensureSchema(runner, ["CREATE TABLE IF NOT EXISTS links (id TEXT)"])).toEqual({ status: "busy" });
  });
});

// Lock contention and server-side timeouts need real sessions, which PGlite can't provide. Point
// TEST_DATABASE_URL at a disposable Postgres to run it; it only touches a
// throwaway schema.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)("ensureSchema under contention (real Postgres)", () => {
  it("gives up after lock_timeout while an idle transaction holds the table, then succeeds once it's released", async () => {
    const schemaName = `sb_locktest_${Date.now()}`;
    const admin = postgres(TEST_DATABASE_URL!, { max: 1 });
    await admin.unsafe(`CREATE SCHEMA ${schemaName}`);
    const opts = { max: 1, connection: { search_path: schemaName } };
    const holder = postgres(TEST_DATABASE_URL!, opts);
    const app = postgres(TEST_DATABASE_URL!, opts);
    const runner: SqlRunner = {
      query: (text) => app.unsafe(text) as never,
      transaction: (fn) => app.begin((tx) => fn({ query: (text) => tx.unsafe(text) as never })) as never,
    };
    try {
      await ensureSchema(runner, bootstrapStatements);
      await app.unsafe("ALTER TABLE domain_favicons DROP COLUMN last_fetched_at");

      // An idle-in-transaction session holding ACCESS SHARE from a plain select.
      const reserved = await holder.reserve();
      await reserved.unsafe("BEGIN");
      await reserved.unsafe("SELECT * FROM domain_favicons LIMIT 1");

      const started = Date.now();
      const blocked = await ensureSchema(runner, bootstrapStatements);
      const waited = Date.now() - started;
      expect(blocked.status).toBe("timeout");
      expect(waited).toBeGreaterThanOrEqual(2900);
      expect(waited).toBeLessThan(6000);
      // Reads aren't stuck behind an abandoned ALTER.
      await expect(app.unsafe("SELECT count(*) FROM domain_favicons")).resolves.toBeDefined();

      await reserved.unsafe("ROLLBACK");
      reserved.release();
      const retried = await ensureSchema(runner, bootstrapStatements);
      expect(retried.status).toBe("applied");
    } finally {
      await holder.end();
      await app.end();
      await admin.unsafe(`DROP SCHEMA ${schemaName} CASCADE`);
      await admin.end();
    }
  }, 30_000);

  it("lets the server end a DDL transaction whose client freezes mid-way (idle_in_transaction_session_timeout)", async () => {
    const schemaName = `sb_idletest_${Date.now()}`;
    const admin = postgres(TEST_DATABASE_URL!, { max: 1 });
    await admin.unsafe(`CREATE SCHEMA ${schemaName}`);
    const app = postgres(TEST_DATABASE_URL!, { max: 1, connection: { search_path: schemaName, application_name: schemaName } });
    const frozen: SqlRunner = {
      query: (text) => app.unsafe(text) as never,
      transaction: (fn) =>
        app.begin((tx) =>
          fn({
            query: async (text) => {
              // Simulate an instance frozen right before the advisory-lock query.
              if (/advisory/.test(text)) await new Promise((r) => setTimeout(r, 7000));
              return tx.unsafe(text) as never;
            },
          }),
        ) as never,
    };
    try {
      const pending = ensureSchema(frozen, ["CREATE TABLE IF NOT EXISTS links (id TEXT)"]);
      await new Promise((r) => setTimeout(r, 6000));
      const [{ n }] = await admin.unsafe(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = $1 AND state = 'idle in transaction'",
        [schemaName],
      );
      expect(n).toBe(0);
      expect((await pending).status).toBe("failed");
    } finally {
      await app.end({ timeout: 1 }).catch(() => {});
      await admin.unsafe(`DROP SCHEMA ${schemaName} CASCADE`);
      await admin.end();
    }
  }, 30_000);
});
