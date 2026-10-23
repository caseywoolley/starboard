// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  PENDING_COLLECTION_OPS_KEY,
  queueCollectionOp,
  readPendingCollectionOps,
  clearCollectionOp,
  flushPendingCollectionOps,
  type PendingCollectionOp,
} from "@/lib/pending-collection-ops";

function rawOps(): PendingCollectionOp[] {
  const raw = localStorage.getItem(PENDING_COLLECTION_OPS_KEY);
  return raw ? (JSON.parse(raw) as PendingCollectionOp[]) : [];
}

function response(status: number, body: unknown = { ok: true }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("pending collection ops", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("queues nothing before anything failed", () => {
    expect(readPendingCollectionOps()).toEqual([]);
  });

  it("queues a delete op", () => {
    queueCollectionOp({ kind: "delete", id: "c1" });
    const ops = readPendingCollectionOps();
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe("delete");
    expect(ops[0].id).toBe("c1");
  });

  it("merges repeated updates for the same collection", () => {
    queueCollectionOp({ kind: "update", id: "c1", payload: { name: "A" } });
    queueCollectionOp({ kind: "update", id: "c1", payload: { description: "B" } });

    const ops = readPendingCollectionOps();
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe("update");
    expect(ops[0].payload).toEqual({ name: "A", description: "B" });
  });

  it("a queued delete removes the queued updates for the same collection", () => {
    queueCollectionOp({ kind: "update", id: "c1", payload: { name: "A" } });
    queueCollectionOp({ kind: "delete", id: "c1" });

    const ops = readPendingCollectionOps();
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe("delete");
  });

  it("clears a queued op by id and kind", () => {
    queueCollectionOp({ kind: "delete", id: "c1" });
    queueCollectionOp({ kind: "update", id: "c2", payload: { name: "B" } });

    clearCollectionOp("c1", "delete");
    expect(readPendingCollectionOps().map((o) => o.id)).toEqual(["c2"]);

    clearCollectionOp("c2", "update");
    expect(readPendingCollectionOps()).toEqual([]);
    expect(localStorage.getItem(PENDING_COLLECTION_OPS_KEY)).toBeNull();
  });

  it("keeps a queued op when the server is unavailable (503)", async () => {
    queueCollectionOp({ kind: "update", id: "c1", payload: { name: "A" } });

    const fetchImpl = vi.fn(async () => response(503, { error: "Database unavailable" }));
    await flushPendingCollectionOps(fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const ops = readPendingCollectionOps();
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe("update");
    expect(ops[0].payload).toEqual({ name: "A" });
  });

  it("keeps a queued delete when the server is unavailable (503)", async () => {
    queueCollectionOp({ kind: "delete", id: "c1" });

    const fetchImpl = vi.fn(async () => response(503));
    await flushPendingCollectionOps(fetchImpl);

    const ops = readPendingCollectionOps();
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe("delete");
  });

  it("drops a queued update once the server accepts it (200)", async () => {
    queueCollectionOp({ kind: "update", id: "c1", payload: { name: "A" } });

    const fetchImpl = vi.fn(async () => response(200, { id: "c1" }));
    await flushPendingCollectionOps(fetchImpl);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/collections/c1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ name: "A" });
    expect(readPendingCollectionOps()).toEqual([]);
  });

  it("drops a queued delete once the server accepts it (200)", async () => {
    queueCollectionOp({ kind: "delete", id: "c1" });

    const fetchImpl = vi.fn(async () => response(200, { deleted: true }));
    await flushPendingCollectionOps(fetchImpl);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/collections/c1");
    expect(init.method).toBe("DELETE");
    expect(readPendingCollectionOps()).toEqual([]);
  });

  it("drops a queued delete when the collection is already gone (404)", async () => {
    queueCollectionOp({ kind: "delete", id: "c1" });

    const fetchImpl = vi.fn(async () => response(404, { error: "Collection not found" }));
    await flushPendingCollectionOps(fetchImpl);

    expect(readPendingCollectionOps()).toEqual([]);
  });

  it("merges several updates for the same collection into one PATCH", async () => {
    // A queue written by an older client (unmerged ops).
    localStorage.setItem(
      PENDING_COLLECTION_OPS_KEY,
      JSON.stringify([
        { kind: "update", id: "c1", payload: { name: "A" }, at: 1 },
        { kind: "update", id: "c1", payload: { description: "B" }, at: 2 },
      ]),
    );

    const fetchImpl = vi.fn(async () => response(200));
    await flushPendingCollectionOps(fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ name: "A", description: "B" });
    expect(readPendingCollectionOps()).toEqual([]);
  });

  it("keeps the ops when the network is down and never throws", async () => {
    queueCollectionOp({ kind: "delete", id: "c1" });

    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });
    await expect(flushPendingCollectionOps(fetchImpl)).resolves.toBeUndefined();

    expect(readPendingCollectionOps()).toHaveLength(1);
  });

  it("does nothing when there is nothing queued", async () => {
    const fetchImpl = vi.fn(async () => response(200));
    await flushPendingCollectionOps(fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
