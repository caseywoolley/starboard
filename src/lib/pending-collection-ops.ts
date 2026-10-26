// ─── Pending collection operations (outage queue) ──────────────────────────
//
// Starboard is local-first: a collection delete or rename is applied to the
// in-memory collections immediately and persisted to Postgres afterwards.
// The database can be unreachable for a while (a Neon compute-quota outage, a
// flaky network, a cold start). In that case the optimistic change must NOT be
// undone — a delete that was rolled back because the server was down is how a
// deleted collection came back.
//
// So a failed mutation is parked here (localStorage) and replayed later:
//   - on provider boot (after the preload finished),
//   - when the browser reports it is back online,
//   - when the tab becomes visible again.
//
// The queue is intentionally tiny and best-effort: every entry is idempotent
// (DELETE by id, PATCH with an absolute field payload), and an op is dropped
// as soon as the server confirms it.

export type PendingCollectionOpKind = "delete" | "update";

export type PendingCollectionOp = {
  kind: PendingCollectionOpKind;
  id: string;
  /** Field values for an "update" op (PATCH body). */
  payload?: Record<string, unknown>;
  /** Epoch ms of the last time the op was queued/merged. */
  at: number;
};

export const PENDING_COLLECTION_OPS_KEY = "sb:pendingCollectionOps";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function isValidOp(op: unknown): op is PendingCollectionOp {
  if (!op || typeof op !== "object") return false;
  const o = op as Partial<PendingCollectionOp>;
  if (o.kind !== "delete" && o.kind !== "update") return false;
  if (typeof o.id !== "string" || o.id.length === 0) return false;
  if (o.payload !== undefined && (typeof o.payload !== "object" || o.payload === null)) return false;
  return true;
}

/** All queued ops, oldest first. Never throws; a broken/legacy payload is
 *  simply ignored. */
export function readPendingCollectionOps(): PendingCollectionOp[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(PENDING_COLLECTION_OPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidOp).map((op) => ({
      kind: op.kind,
      id: op.id,
      payload: op.payload,
      at: typeof op.at === "number" ? op.at : 0,
    }));
  } catch (e) {
    console.warn("[sb-pending-ops] read failed", e);
    return [];
  }
}

function writePendingCollectionOps(ops: PendingCollectionOp[]): void {
  const store = storage();
  if (!store) return;
  try {
    if (ops.length === 0) store.removeItem(PENDING_COLLECTION_OPS_KEY);
    else store.setItem(PENDING_COLLECTION_OPS_KEY, JSON.stringify(ops));
  } catch (e) {
    console.warn("[sb-pending-ops] write failed", e);
  }
}

/**
 * Queue a collection mutation that could not reach the server.
 *
 * Coalescing rules:
 *   - a "delete" drops every queued "update" for the same collection (the
 *     collection is gone; replaying an update for it is pointless),
 *   - an "update" merges its payload into a queued update for the same
 *     collection, so N offline renames collapse into one PATCH.
 */
export function queueCollectionOp(op: {
  kind: PendingCollectionOpKind;
  id: string;
  payload?: Record<string, unknown>;
}): void {
  if (!op || typeof op.id !== "string" || op.id.length === 0) return;
  const ops = readPendingCollectionOps();
  const at = Date.now();

  if (op.kind === "delete") {
    const kept = ops.filter((o) => o.id !== op.id);
    kept.push({ kind: "delete", id: op.id, at });
    writePendingCollectionOps(kept);
    return;
  }

  // A collection that is queued for deletion is gone — an update for it would
  // only resurrect a row the user removed.
  if (ops.some((o) => o.kind === "delete" && o.id === op.id)) return;

  const payload = { ...(op.payload ?? {}) };
  const existing = ops.find((o) => o.kind === "update" && o.id === op.id);
  if (existing) {
    existing.payload = { ...(existing.payload ?? {}), ...payload };
    existing.at = at;
  } else {
    ops.push({ kind: "update", id: op.id, payload, at });
  }
  writePendingCollectionOps(ops);
}

/** Drop a queued op (e.g. the server accepted it after all). */
export function clearCollectionOp(id: string, kind: PendingCollectionOpKind): void {
  if (!id) return;
  const ops = readPendingCollectionOps();
  const kept = ops.filter((o) => !(o.id === id && o.kind === kind));
  if (kept.length === ops.length) return;
  writePendingCollectionOps(kept);
}

async function replayDelete(impl: FetchLike, op: PendingCollectionOp): Promise<boolean> {
  try {
    const res = await impl(`/api/collections/${encodeURIComponent(op.id)}`, { method: "DELETE" });
    if (!res) return false;
    // 200 → deleted, 404 → already gone (the goal is reached either way).
    return res.ok || res.status === 404;
  } catch (e) {
    console.warn("[sb-pending-ops] delete replay failed", e);
    return false;
  }
}

async function replayUpdate(impl: FetchLike, op: PendingCollectionOp): Promise<boolean> {
  try {
    const res = await impl(`/api/collections/${encodeURIComponent(op.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(op.payload ?? {}),
    });
    if (!res) return false;
    return res.ok;
  } catch (e) {
    console.warn("[sb-pending-ops] update replay failed", e);
    return false;
  }
}

/**
 * Replay every queued op. Ops that the server confirms are dropped, everything
 * else stays queued for the next attempt. Never throws.
 */
export async function flushPendingCollectionOps(fetchImpl?: FetchLike): Promise<void> {
  const impl: FetchLike =
    fetchImpl ?? ((input, init) => fetch(input, init as RequestInit) as Promise<Response>);

  let ops: PendingCollectionOp[];
  try {
    ops = readPendingCollectionOps();
  } catch {
    return;
  }
  if (ops.length === 0) return;

  const remaining: PendingCollectionOp[] = [];

  // Deletes first: a deleted collection must never be updated afterwards.
  const deleteIds = new Set<string>();
  for (const op of ops.filter((o) => o.kind === "delete")) {
    deleteIds.add(op.id);
    const ok = await replayDelete(impl, op);
    if (!ok) remaining.push(op);
  }

  // Updates: several updates for the same collection collapse into one PATCH
  // with the merged payload.
  const merged = new Map<string, PendingCollectionOp>();
  for (const op of ops.filter((o) => o.kind === "update")) {
    if (deleteIds.has(op.id)) continue;
    const prev = merged.get(op.id);
    if (prev) {
      merged.set(op.id, {
        kind: "update",
        id: op.id,
        payload: { ...(prev.payload ?? {}), ...(op.payload ?? {}) },
        at: prev.at,
      });
    } else {
      merged.set(op.id, op);
    }
  }
  for (const op of merged.values()) {
    const ok = await replayUpdate(impl, op);
    if (!ok) remaining.push(op);
  }

  try {
    writePendingCollectionOps(remaining);
  } catch (e) {
    console.warn("[sb-pending-ops] persist after flush failed", e);
  }
}
