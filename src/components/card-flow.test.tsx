// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act, within } from "@testing-library/react";
import type { OmnibarToken } from "@/types/omnibar";

type Call = { url: string; method: string; body: any };
const api = vi.hoisted(() => ({
  calls: [] as Call[],
  failCreate: false,
  nextId: 1,
}));

const fetchMock = vi.hoisted(() =>
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    api.calls.push({ url, method, body });
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/preload") {
      return json({ links: [], collections: [], facets: [], linkFacets: [], settings: null, domainFavicons: [] });
    }
    if (url === "/api/collections" && method === "POST") {
      if (api.failCreate) return json({ error: "boom" }, 500);
      const id = `srv-${api.nextId++}`;
      return json({ id, name: body.name, description: null, layoutPosition: null, createdAt: new Date().toISOString() }, 201);
    }
    if (url.startsWith("/api/collections/") && method === "PATCH") {
      return json({ id: url.split("/").pop(), ...body });
    }
    return json({});
  },
);

vi.stubGlobal("fetch", fetchMock);

let StarboardProvider: typeof import("@/lib/starboard-context").StarboardProvider;
let useStarboard: typeof import("@/lib/starboard-context").useStarboard;
let useSearchSession: typeof import("@/hooks/use-search-session").useSearchSession;
let SaveCollectionModal: typeof import("@/components/save-collection-modal").SaveCollectionModal;
let db: typeof import("@/lib/starboard-db");

beforeAll(async () => {
  ({ StarboardProvider, useStarboard } = await import("@/lib/starboard-context"));
  ({ useSearchSession } = await import("@/hooks/use-search-session"));
  ({ SaveCollectionModal } = await import("@/components/save-collection-modal"));
  db = await import("@/lib/starboard-db");
});

const REACT_FILTER: OmnibarToken[] = [
  { type: "text-search", id: "t1", field: "global", value: "react", exact: false, negated: false },
];
const DOCS_FILTER: OmnibarToken[] = [
  ...REACT_FILTER,
  { type: "text-search", id: "t2", field: "domain", value: "react.dev", exact: false, negated: false },
];

/** Mirrors how the dashboard wires the session to the provider + save dialog;
 *  the "Add filter" buttons stand in for committing pills in the omnibar. */
function Board() {
  const { collections, createCollection, updateCollection } = useStarboard();
  const session = useSearchSession({
    getCollection: (id) => {
      const c = db.collectionsCollection.get(id);
      return c ? { id: c.id, name: c.name, omnibarTokens: c.omnibarTokens ?? [] } : null;
    },
    onCreate: async (p) => { await createCollection(p); },
    onUpdate: async (id, p) => { await updateCollection(id, p); },
  });
  return (
    <div>
      <span data-testid="mode">{session.searchMode ? (session.editingId ? "editing" : "new") : "board"}</span>
      <ul>
        {collections.map((c) => (
          <li key={c.id} data-testid="card" data-id={c.id}>
            {c.name}
            <button onClick={() => session.editCollection(c.id)}>Edit {c.name}</button>
          </li>
        ))}
      </ul>
      <button onClick={() => session.enterSearch()}>New collection</button>
      <button onClick={() => session.setTokens(REACT_FILTER)}>Add react filter</button>
      <button onClick={() => session.setTokens(DOCS_FILTER)}>Add docs filter</button>
      <button onClick={() => session.openSaveModal()}>Save</button>
      <SaveCollectionModal
        open={session.saveModalOpen}
        initialName={session.editingId ? session.collectionName : ""}
        isEditing={!!session.editingId}
        filterCount={session.tokens.length}
        matchCount={0}
        onSave={session.save}
        onSaveAsNew={session.saveAsNew}
        onClose={session.closeSaveModal}
      />
    </div>
  );
}

async function renderBoard() {
  render(<StarboardProvider><Board /></StarboardProvider>);
  // The first preload request starts at module import; let the provider settle.
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
}

const dialog = () => screen.getByRole("dialog");
const nameInput = () => screen.getByLabelText("Collection name") as HTMLInputElement;
const cardNames = () => screen.queryAllByTestId("card").map((el) => el.firstChild?.textContent);

beforeEach(() => {
  api.calls = [];
  api.failCreate = false;
  localStorage.clear();
  db.hydrateCollections([]);
});

afterEach(() => cleanup());

describe("card create / save / edit flow", () => {
  it("creates a card from the current filters and swaps in the server id", async () => {
    await renderBoard();
    fireEvent.click(screen.getByText("New collection"));
    expect(screen.getByTestId("mode").textContent).toBe("new");
    fireEvent.click(screen.getByText("Add react filter"));
    fireEvent.click(screen.getByText("Save"));

    expect(dialog()).toBeTruthy();
    expect(screen.getByText("Save as new collection")).toBeTruthy();
    expect(screen.getByText("1 filter · 0 links")).toBeTruthy();
    // Empty names can't be saved.
    expect((within(dialog()).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(nameInput(), { target: { value: "  React reading  " } });
    await act(async () => { fireEvent.submit(dialog()); });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("mode").textContent).toBe("board");
    await waitFor(() => expect(screen.getAllByTestId("card")[0].getAttribute("data-id")).toBe("srv-1"));
    expect(cardNames()).toEqual(["React reading"]);

    const post = api.calls.find((c) => c.method === "POST" && c.url === "/api/collections")!;
    expect(post.body.name).toBe("React reading");
    expect(post.body.omnibarTokens).toEqual(REACT_FILTER);
    expect(post.body.filterRules.textQuery).toBe("react");

    // Saved locally for the instant-boot path.
    expect(JSON.parse(localStorage.getItem("sb-collections")!)[0].id).toBe("srv-1");
  });

  it("edits an existing card: prefilled name, updated filters, PATCH to the same id", async () => {
    await renderBoard();
    fireEvent.click(screen.getByText("New collection"));
    fireEvent.click(screen.getByText("Add react filter"));
    fireEvent.click(screen.getByText("Save"));
    fireEvent.change(nameInput(), { target: { value: "React" } });
    await act(async () => { fireEvent.submit(dialog()); });
    await waitFor(() => expect(screen.getAllByTestId("card")[0].getAttribute("data-id")).toMatch(/^srv-/));
    const id = screen.getAllByTestId("card")[0].getAttribute("data-id")!;

    fireEvent.click(screen.getByText("Edit React"));
    expect(screen.getByTestId("mode").textContent).toBe("editing");
    fireEvent.click(screen.getByText("Add docs filter"));
    fireEvent.click(screen.getByText("Save"));

    expect(screen.getByText("Update collection")).toBeTruthy();
    expect(nameInput().value).toBe("React");
    fireEvent.change(nameInput(), { target: { value: "React docs" } });
    await act(async () => { fireEvent.submit(dialog()); });

    await waitFor(() => expect(cardNames()).toEqual(["React docs"]));
    const patch = api.calls.find((c) => c.method === "PATCH")!;
    expect(patch.url).toBe(`/api/collections/${id}`);
    expect(patch.body.omnibarTokens).toEqual(DOCS_FILTER);
    expect(db.collectionsCollection.get(id)?.omnibarTokens).toEqual(DOCS_FILTER);
  });

  it("can save an edited search as a new card, leaving the original untouched", async () => {
    await renderBoard();
    fireEvent.click(screen.getByText("New collection"));
    fireEvent.click(screen.getByText("Add react filter"));
    fireEvent.click(screen.getByText("Save"));
    fireEvent.change(nameInput(), { target: { value: "React" } });
    await act(async () => { fireEvent.submit(dialog()); });
    await waitFor(() => expect(cardNames()).toEqual(["React"]));

    fireEvent.click(screen.getByText("Edit React"));
    fireEvent.click(screen.getByText("Add docs filter"));
    fireEvent.click(screen.getByText("Save"));
    fireEvent.change(nameInput(), { target: { value: "React docs" } });
    await act(async () => { fireEvent.click(within(dialog()).getByRole("button", { name: "Save as new" })); });

    await waitFor(() => expect(cardNames()?.sort()).toEqual(["React", "React docs"]));
    expect(api.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("Escape in the dialog backs out without saving", async () => {
    await renderBoard();
    fireEvent.click(screen.getByText("New collection"));
    fireEvent.click(screen.getByText("Save"));
    fireEvent.keyDown(nameInput(), { key: "Escape" });
    // The dialog fades out before it unmounts.
    expect(screen.getByRole("dialog").getAttribute("data-state")).toBe("closing");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("mode").textContent).toBe("new");
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("keeps the optimistic card (never an undefined id) when the server rejects the create", async () => {
    api.failCreate = true;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await renderBoard();
    fireEvent.click(screen.getByText("New collection"));
    fireEvent.click(screen.getByText("Save"));
    fireEvent.change(nameInput(), { target: { value: "Offline card" } });
    await act(async () => { fireEvent.submit(dialog()); });

    await waitFor(() => expect(cardNames()).toEqual(["Offline card"]));
    const ids = [...db.collectionsCollection.keys()];
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    err.mockRestore();
  });
});
