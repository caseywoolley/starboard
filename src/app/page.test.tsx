// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";

const api = vi.hoisted(() => ({ calls: [] as { url: string; method: string }[] }));

const fetchMock = vi.hoisted(() =>
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    api.calls.push({ url, method });
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/preload") {
      return json({ links: [], collections: [], facets: [], linkFacets: [], settings: null, domainFavicons: [] });
    }
    if (url === "/api/preload/version") {
      return json({ schema: 1, tokens: { links: "a", linkFacets: "a", domainFavicons: "a", small: "a" } });
    }
    return json({});
  },
);

vi.stubGlobal("fetch", fetchMock);

class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
vi.stubGlobal("ResizeObserver", ObserverStub);
vi.stubGlobal("IntersectionObserver", ObserverStub);

let StarboardProvider: typeof import("@/lib/starboard-context").StarboardProvider;
let Home: typeof import("@/app/page").default;
let db: typeof import("@/lib/starboard-db");
let clearPreloadCache: typeof import("@/lib/preload-cache").clearPreloadCache;

beforeAll(async () => {
  ({ StarboardProvider } = await import("@/lib/starboard-context"));
  ({ default: Home } = await import("@/app/page"));
  db = await import("@/lib/starboard-db");
  ({ clearPreloadCache } = await import("@/lib/preload-cache"));
});

async function renderBoard() {
  render(
    <StarboardProvider>
      <Home />
    </StarboardProvider>,
  );
  // Let the provider's preload settle.
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

const omnibarInput = () => screen.getByLabelText("Search or filter links") as HTMLInputElement;

beforeEach(() => {
  api.calls = [];
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  db.clearCollectionTombstones();
  clearPreloadCache();
  db.hydrateCollections([]);
});

afterEach(() => cleanup());

describe("new collection", () => {
  it("the floating + button opens the search view and focuses the omnibar", async () => {
    await renderBoard();
    expect(screen.queryByTestId("search-view")).toBeNull();

    fireEvent.click(screen.getByTestId("new-collection"));

    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(omnibarInput()));
  });

  it("the N shortcut does the same thing", async () => {
    await renderBoard();
    expect(screen.queryByTestId("search-view")).toBeNull();

    fireEvent.keyDown(window, { key: "n" });

    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(omnibarInput()));
  });

  it("the / shortcut opens the search view", async () => {
    await renderBoard();
    fireEvent.keyDown(window, { key: "/" });
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());
  });
});

describe("dismissing the search view", () => {
  it("closes right away when nothing was typed", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("search-view")).toBeNull());
    expect(screen.queryByTestId("unsaved-dialog")).toBeNull();
  });

  it("asks before dropping text that was typed but never saved", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });
    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.getByTestId("unsaved-dialog")).toBeTruthy());
    // The search view stays open behind the prompt.
    expect(screen.getByTestId("search-view")).toBeTruthy();
  });

  it("keeps the search open when the prompt is cancelled", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("unsaved-dialog")).toBeTruthy());

    fireEvent.click(screen.getByTestId("unsaved-cancel"));

    await waitFor(() => expect(screen.queryByTestId("unsaved-dialog")).toBeNull());
    expect(screen.getByTestId("search-view")).toBeTruthy();
    expect(omnibarInput().value).toBe("react");
  });

  it("discards the changes and closes the search view", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("unsaved-dialog")).toBeTruthy());

    fireEvent.click(screen.getByTestId("unsaved-discard"));

    await waitFor(() => expect(screen.queryByTestId("search-view")).toBeNull());
  });

  it("saves the typed text as a new collection", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("unsaved-dialog")).toBeTruthy());

    fireEvent.click(screen.getByTestId("unsaved-save"));

    // The save dialog asks for the name of the new collection.
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
  });
});

describe("the close button", () => {
  it("is an X in the header instead of the back arrow", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    expect(screen.queryByTestId("back-to-dashboard")).toBeNull();
    const close = screen.getByTestId("close-modal");
    expect(close.getAttribute("aria-label")).toBe("Close");
    expect(close.tagName).toBe("BUTTON");
  });

  it("closes the search view right away when nothing was changed", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.click(screen.getByTestId("close-modal"));

    await waitFor(() => expect(screen.queryByTestId("search-view")).toBeNull());
    expect(screen.queryByTestId("unsaved-dialog")).toBeNull();
  });

  it("asks before dropping unsaved changes, like clicking outside does", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });
    fireEvent.click(screen.getByTestId("close-modal"));

    await waitFor(() => expect(screen.getByTestId("unsaved-dialog")).toBeTruthy());
    // The search view stays open behind the prompt.
    expect(screen.getByTestId("search-view")).toBeTruthy();
  });
});

describe("the save button", () => {
  it("stays hidden while there is nothing to save", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    expect(screen.queryByTestId("save-search")).toBeNull();
  });

  it("shows up as soon as there are unsaved changes", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });

    await waitFor(() => expect(screen.getByTestId("save-search")).toBeTruthy());
  });

  it("says Update when a collection is being edited", async () => {
    window.history.replaceState({}, "", "/?edit=col-1");
    await renderBoard();
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    expect(screen.queryByTestId("save-search")).toBeNull();

    fireEvent.change(omnibarInput(), { target: { value: "react" } });

    await waitFor(() => expect(screen.getByTestId("save-search")).toBeTruthy());
    expect(screen.getByTestId("save-search").textContent).toContain("Update");
  });

  it("still saves with the keyboard shortcut while the button is hidden", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    expect(screen.queryByTestId("save-search")).toBeNull();

    fireEvent.keyDown(window, { key: "s", metaKey: true });

    // The save dialog asks for the name of the new collection.
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
  });
});

describe("omnibar dropdowns", () => {
  it("portals the sort menu out of the search modal", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.click(screen.getByTestId("sort-by"));

    await waitFor(() => expect(screen.getByTestId("sort-menu")).toBeTruthy());
    const menu = screen.getByTestId("sort-menu");
    // The modal's own panels paint over anything that stays inside them, so
    // the menu has to live outside the modal subtree.
    expect(screen.getByTestId("search-view").contains(menu)).toBe(false);

    const wrapper = document.querySelector("[data-omnibar-dropdown]");
    expect(wrapper?.parentElement).toBe(document.body);
    expect(Number((wrapper as HTMLElement).style.zIndex)).toBeGreaterThan(40);
  });

  it("portals the suggestion dropdown out of the search modal", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("new-collection"));
    await waitFor(() => expect(screen.getByTestId("search-view")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "t" } });

    await waitFor(() => expect(screen.getByTestId("omnibar-suggestions")).toBeTruthy());
    const dropdown = screen.getByTestId("omnibar-suggestions");
    expect(screen.getByTestId("search-view").contains(dropdown)).toBe(false);
    expect(dropdown.parentElement).toBe(document.body);
  });
});

describe("clean view", () => {
  it("toggles the link-first view and persists the choice", async () => {
    await renderBoard();
    const toggle = screen.getByTestId("clean-view-toggle");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("sb-clean-view")).toBe("1");
    expect(document.querySelector(".sb-clean-view")).toBeTruthy();
  });

  it("opens quick search with / and closes it with Escape", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("clean-view-toggle"));

    fireEvent.keyDown(window, { key: "/" });

    await waitFor(() => expect(screen.getByTestId("quick-search")).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(omnibarInput()));

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("quick-search")).toBeNull());
  });

  it("closes quick search with Escape after a query was entered", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("clean-view-toggle"));

    fireEvent.keyDown(window, { key: "/" });
    await waitFor(() => expect(screen.getByTestId("quick-search")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "react" } });
    fireEvent.keyDown(window, { key: "Enter" });

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("quick-search")).toBeNull());
    expect(screen.queryByTestId("unsaved-dialog")).toBeNull();
  });

  it("closes an open suggestions dropdown first, then quick search on the next Escape", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("clean-view-toggle"));

    fireEvent.keyDown(window, { key: "/" });
    await waitFor(() => expect(screen.getByTestId("quick-search")).toBeTruthy());

    fireEvent.change(omnibarInput(), { target: { value: "t" } });
    await waitFor(() => expect(screen.getByTestId("omnibar-suggestions")).toBeTruthy());

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("omnibar-suggestions")).toBeNull());
    expect(screen.getByTestId("quick-search")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("quick-search")).toBeNull());
    expect(screen.queryByTestId("unsaved-dialog")).toBeNull();
  });

  it("does not open quick search when / is typed in an input", async () => {
    await renderBoard();
    fireEvent.click(screen.getByTestId("clean-view-toggle"));
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    fireEvent.keyDown(input, { key: "/" });

    expect(screen.queryByTestId("quick-search")).toBeNull();
    input.remove();
  });
});
