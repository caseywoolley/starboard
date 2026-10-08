// Startup schema check. Reads the catalog first and only runs DDL for objects
// that are actually missing: even `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`
// takes an ACCESS EXCLUSIVE lock, so running it unconditionally on every cold
// start queues every query on that table behind any open transaction.

export interface SqlRunner {
  query<T = Record<string, unknown>>(text: string): Promise<T[]>;
  transaction<T>(fn: (tx: Pick<SqlRunner, "query">) => Promise<T>): Promise<T>;
}

export type SchemaObject =
  | { kind: "table"; table: string }
  | { kind: "column"; table: string; column: string }
  | { kind: "index"; index: string };

export const DDL_LOCK_TIMEOUT = "3s";
export const DDL_STATEMENT_TIMEOUT = "20s";
export const DDL_IDLE_IN_TRANSACTION_TIMEOUT = "5s";
/** Transaction-scoped advisory lock key ("sbschema"), safe behind a transaction pooler. */
export const SCHEMA_LOCK_KEY = "8314334732869791073";

export function schemaObjectOf(stmt: string): SchemaObject {
  let m = stmt.match(/^\s*CREATE TABLE IF NOT EXISTS\s+"?(\w+)"?/i);
  if (m) return { kind: "table", table: m[1] };
  m = stmt.match(/^\s*ALTER TABLE\s+"?(\w+)"?\s+ADD COLUMN IF NOT EXISTS\s+"?(\w+)"?/i);
  if (m) return { kind: "column", table: m[1], column: m[2] };
  m = stmt.match(/^\s*CREATE (?:UNIQUE )?INDEX IF NOT EXISTS\s+"?(\w+)"?/i);
  if (m) return { kind: "index", index: m[1] };
  throw new Error(`[db] bootstrap statement has no catalog check: ${stmt.slice(0, 80)}`);
}

interface Catalog { tables: Set<string>; columns: Set<string>; indexes: Set<string> }

async function readCatalog(q: Pick<SqlRunner, "query">): Promise<Catalog> {
  const tables = await q.query<{ name: string }>(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema()",
  );
  const columns = await q.query<{ name: string }>(
    "SELECT table_name || '.' || column_name AS name FROM information_schema.columns WHERE table_schema = current_schema()",
  );
  const indexes = await q.query<{ name: string }>(
    "SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema()",
  );
  return {
    tables: new Set(tables.map((r) => r.name)),
    columns: new Set(columns.map((r) => r.name)),
    indexes: new Set(indexes.map((r) => r.name)),
  };
}

function isPresent(obj: SchemaObject, c: Catalog): boolean {
  if (obj.kind === "table") return c.tables.has(obj.table);
  if (obj.kind === "column") return c.columns.has(`${obj.table}.${obj.column}`);
  return c.indexes.has(obj.index);
}

export async function missingStatements(q: Pick<SqlRunner, "query">, statements: string[]): Promise<string[]> {
  const catalog = await readCatalog(q);
  return statements.filter((s) => !isPresent(schemaObjectOf(s), catalog));
}

export type EnsureSchemaResult =
  | { status: "present" }
  | { status: "applied"; applied: string[] }
  | { status: "busy" }
  | { status: "timeout"; error: unknown }
  | { status: "failed"; error: unknown };

/** 55P03 lock_not_available (lock_timeout), 57014 query_canceled (statement_timeout). */
const isTimeout = (err: unknown) => {
  const code = (err as { code?: string } | null)?.code;
  return code === "55P03" || code === "57014";
};

/**
 * Brings the schema up to date without ever hanging the caller:
 * - read-only catalog check first, in autocommit: a serverless instance frozen
 *   mid-check can't leave a session idle in transaction
 * - only when something is missing, DDL runs in one transaction with
 *   `lock_timeout`, `statement_timeout` and `idle_in_transaction_session_timeout`
 * - concurrent cold starts serialize on a transaction advisory lock; losers skip
 * - a timeout rolls back, is reported, and is retried on a later process start
 * `optional` statements (e.g. a unique index old data may violate) run in their
 * own guarded transaction so their failure can't roll back the required DDL.
 */
export async function ensureSchema(runner: SqlRunner, statements: string[], optional: string[] = []): Promise<EnsureSchemaResult> {
  const missing = await missingStatements(runner, [...statements, ...optional]);
  if (missing.length === 0) return { status: "present" };

  const required = missing.filter((s) => !optional.includes(s));
  const extra = missing.filter((s) => optional.includes(s));
  const applied: string[] = [];

  const guarded = (stmts: string[]) =>
    runner.transaction(async (tx) => {
      await tx.query(`SET LOCAL lock_timeout = '${DDL_LOCK_TIMEOUT}'`);
      await tx.query(`SET LOCAL statement_timeout = '${DDL_STATEMENT_TIMEOUT}'`);
      await tx.query(`SET LOCAL idle_in_transaction_session_timeout = '${DDL_IDLE_IN_TRANSACTION_TIMEOUT}'`);
      const [{ locked }] = await tx.query<{ locked: boolean }>(`SELECT pg_try_advisory_xact_lock(${SCHEMA_LOCK_KEY}) AS locked`);
      if (!locked) return false;
      // Another process may have finished between the first check and the lock.
      const ran: string[] = [];
      for (const stmt of await missingStatements(tx, stmts)) {
        await tx.query(stmt);
        ran.push(stmt);
      }
      return ran;
    });

  try {
    if (required.length) {
      const ran = await guarded(required);
      if (!ran) return { status: "busy" };
      applied.push(...ran);
    }
  } catch (error) {
    return isTimeout(error) ? { status: "timeout", error } : { status: "failed", error };
  }
  if (extra.length) {
    try {
      applied.push(...((await guarded(extra)) || []));
    } catch (error) {
      console.warn("[db] optional schema statement skipped:", (error as Error).message ?? error);
    }
  }
  return { status: "applied", applied };
}
