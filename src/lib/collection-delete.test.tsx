// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import type { CollectionRecord } from "@/lib/starboard-db";

type Call = { url: string; method: string };
const api = vi.hoisted(() => ({
  calls: [] as Call[],
  serverCollections: [] as CollectionRecord[],
}));

const fetchMock = vi.hoisted(() =>
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    api.calls.push({ url, method });
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/preload") {
      return json({
        links: [],
        collections: api.serverCollections,
        facets: [],
        linkFacets: [],
        settings: null,
        domainFavicons: [],
      });
    }
    if (url === "/api/preload/version") {
      return json({ schema: 1, tokens: { links: "a", linkFacets: "a", domainFavicons: "a", small: "a" } });
    }
    if (url.startsWith("/api/collections/") && method === "DELETE") {
      // The server drops the row.
      api.serverCollections = api.serverCollections.filter((c) => c.id !== url.split("/").pop());
      return json({ deleted: true });
    }
    return json({});
  },
);

vi.stubGlobal("fetch", fetchMock);

let StarboardProvider: typeof import("@/lib/starboard-context").StarboardProvider;
let useStarboard: typeof import("@/lib/starboard-context").useStarboard;
let db: typeof import("@/lib/starboard-db");
let clearPreloadCache: typeof import("@/lib/preload-cache").clearPreloadCache;

beforeAll(async () => {
  ({ StarboardProvider, useStarboard } = await import("@/lib/starboard-context"));
  db = await import("@/lib/starboard-db");
  ({ clearPreloadCache } = await import("@/lib/preload-cache"));
});

const SERVER_COLLECTION: CollectionRecord = {
  id: "c1",
  name: "Reading",
  description: null,
  filterRules: {},
  displaySettings: {
    viewMode: "icons",
    showFavicon: true,
    showTitle: true,
    showDescription: false,
    showRating: false,
    showDates: false,
    showVisitCount: false,
    showSource: false,
    showTags: false,
  },
  omnibarTokens: [],
  layoutPosition: null,
  dashboardId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function Harness() {
  const { collections, deleteCollection } = useStarboard();
  return (
    <div>
      <span data-testid="names">{collections.map((c) => c.name).join(",")}</span>
      <button onClick={() => void deleteCollection("c1")}>Delete</button>
    </div>
  );
}

async function renderHarness() {
  render(
    <StarboardProvider>
      <Harness />
    </StarboardProvider>,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

beforeEach(() => {
  api.calls = [];
  api.serverCollections = [{ ...SERVER_COLLECTION }];
  localStorage.clear();
  db.clearCollectionTombstones();
  // The preload cache is module state; drop it so every test boots from the
  // server payload instead of the previous test's snapshot.
  clearPreloadCache();
  db.hydrateCollections([]);
});

afterEach(() => cleanup());

describe("deleting a collection", () => {
  it("calls the API and keeps the collection deleted when a stale payload arrives", async () => {
    await renderHarness();
    await waitFor(() => expect(screen.getByTestId("names").textContent).toBe("Reading"));

    fireEvent.click(screen.getByText("Delete"));

    await waitFor(() => expect(screen.getByTestId("names").textContent).toBe(""));
    const del = api.calls.find((c) => c.method === "DELETE");
    expect(del?.url).toBe("/api/collections/c1");
    expect(db.collectionsCollection.get("c1")).toBeUndefined();

    // A stale snapshot (cached preload or an out-of-date server row) still
    // lists the collection — it must not come back.
    db.hydrateCollections([{ ...SERVER_COLLECTION }]);
    expect(db.collectionsCollection.get("c1")).toBeUndefined();
    expect(screen.getByTestId("names").textContent).toBe("");
  });

  it("restores the collection when the server refuses the delete", async () => {
    const failing = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/collections/") && (init?.method ?? "GET") === "DELETE") {
        return new Response("nope", { status: 403 });
      }
      return fetchMock(input, init);
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await renderHarness();
    await waitFor(() => expect(screen.getByTestId("names").textContent).toBe("Reading"));

    fireEvent.click(screen.getByText("Delete"));

    await waitFor(() => expect(db.collectionsCollection.get("c1")).toBeDefined());
    expect(screen.getByTestId("names").textContent).toBe("Reading");
    // The rollback lifts the tombstone, so the collection is not hidden.
    expect(db.isCollectionTombstoned("c1")).toBe(false);
    // A refused delete is not replayed later.
    expect(localStorage.getItem("sb:pendingCollectionOps")).toBeNull();

    failing.mockRestore();
    err.mockRestore();
    warn.mockRestore();
  });

  it("keeps the collection deleted and queues the delete when the server is unavailable", async () => {
    const failing = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/collections/") && (init?.method ?? "GET") === "DELETE") {
        return new Response(JSON.stringify({ error: "Database unavailable" }), { status: 503 });
      }
      return fetchMock(input, init);
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await renderHarness();
    await waitFor(() => expect(screen.getByTestId("names").textContent).toBe("Reading"));

    fireEvent.click(screen.getByText("Delete"));

    await waitFor(() => expect(localStorage.getItem("sb:pendingCollectionOps")).not.toBeNull());
    // The collection stays gone — the server was unavailable, not the delete invalid.
    expect(db.collectionsCollection.get("c1")).toBeUndefined();
    expect(screen.getByTestId("names").textContent).toBe("");
    expect(db.isCollectionTombstoned("c1")).toBe(true);

    const queued = JSON.parse(localStorage.getItem("sb:pendingCollectionOps")!);
    expect(queued).toEqual([expect.objectContaining({ kind: "delete", id: "c1" })]);

    failing.mockRestore();
    warn.mockRestore();
  });
});
