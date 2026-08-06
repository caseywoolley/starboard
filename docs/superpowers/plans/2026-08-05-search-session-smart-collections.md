# Search Session & Smart Collections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make opening a smart collection resume the exact search session (omnibar pills + filters + sort + view + display), persist tokens alongside compiled rules, harden exit UX, and clear P0/P1 debt.

**Architecture:** A `useSearchSession` hook owns session state (mode, editingId, name, tokens, compiled filters/display, dirty). The Omnibar becomes controlled (`tokens` + `onTokensChange`). Collections persist `omnibarTokens` + `filterRules` + `displaySettings`. Dashboard previews keep using `filterRules` via `searchLinksRaw`.

**Tech Stack:** Next.js 16 (App Router), React 19, TanStack DB, better-sqlite3 + Drizzle, Vitest, @dnd-kit, react-grid-layout.

**Spec:** `docs/superpowers/specs/2026-08-05-search-session-smart-collections-design.md`

**Branch:** `feature/search-session-smart-collections`

**Test command:** `npm test` (vitest run). Dev server: `npm run dev`.

---

## File Structure

**New files:**
- `src/lib/search-session-core.ts` — pure, node-testable session reducer + selectors
- `src/hooks/use-search-session.ts` — thin React wrapper over the core
- `src/components/dashboard-results-list.tsx` — extracted from `page.tsx`
- `src/components/collection-grid.tsx` — extracted from `page.tsx`
- `src/lib/display-defaults.ts` — single `DEFAULT_DISPLAY_SETTINGS`
- `src/lib/search-session-core.test.ts` — session logic unit tests (node env)

**Modified files:**
- `src/db/schema.ts` — add `omnibarTokens`
- `src/lib/db.ts` — add safe-column for `omnibar_tokens`
- `src/lib/starboard-db.ts` — `CollectionRecord.omnibarTokens`, field-specific text match, use shared default
- `src/lib/starboard-context.tsx` — hydrate/create/update tokens; optimistic collection+tag; facet-def insert; `backgroundBlur`
- `src/app/api/collections/route.ts` — accept `omnibarTokens`; shared default
- `src/app/api/collections/[id]/route.ts` — allow `omnibarTokens`
- `src/app/api/links/[id]/tags/route.ts` — return `{ attachment, facetDef }`
- `src/app/api/preload/route.ts` — return parsed `omnibarTokens`
- `src/lib/omnibar-compiler.ts` — baseline from shared default; rating not needed here
- `src/lib/omnibar-parameters.ts` — add `rating` param; `last_visited` sort value
- `src/components/omnibar/omnibar.tsx` — controlled tokens mode
- `src/app/page.tsx` — consume `useSearchSession`, extracted components; delete dead code
- `src/components/collection-card.tsx` — delete affordance; typed props
- `AGENTS.md` — document session model

**Deleted files:**
- `src/lib/data.ts`
- `src/lib/actions.ts`
- `src/lib/query-builder.ts`
- `src/app/api/collections/preview/route.ts`
- `src/app/api/collections/[id]/links/route.ts`
- `src/app/api/search/route.ts`
- `src/app/api/collections/display/route.ts` (if unused after grep)

---

## Phase 1 — Persistence layer for tokens + shared defaults

### Task 1: Shared DEFAULT_DISPLAY_SETTINGS

**Files:**
- Create: `src/lib/display-defaults.ts`
- Test: `src/lib/display-defaults.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/display-defaults.test.ts
import { describe, it, expect } from "vitest";
import { DEFAULT_DISPLAY_SETTINGS } from "./display-defaults";

describe("DEFAULT_DISPLAY_SETTINGS", () => {
  it("is a list view with sane show flags", () => {
    expect(DEFAULT_DISPLAY_SETTINGS.viewMode).toBe("list");
    expect(DEFAULT_DISPLAY_SETTINGS.showFavicon).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showTitle).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showTags).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.size).toBe("sm");
  });

  it("returns a fresh object each call via factory", () => {
    const { makeDefaultDisplay } = require("./display-defaults");
    const a = makeDefaultDisplay();
    const b = makeDefaultDisplay();
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- display-defaults`
Expected: FAIL "Cannot find module './display-defaults'"

- [ ] **Step 3: Implement**

```ts
// src/lib/display-defaults.ts
import type { DisplaySettings } from "@/types";

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  viewMode: "list",
  showFavicon: true,
  showTitle: true,
  showDescription: false,
  showRating: false,
  showDates: false,
  showVisitCount: false,
  showSource: false,
  showTags: true,
  size: "sm",
};

/** Fresh mutable copy — use when a component will mutate display flags. */
export function makeDefaultDisplay(): DisplaySettings {
  return { ...DEFAULT_DISPLAY_SETTINGS };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- display-defaults`
Expected: PASS

- [ ] **Step 5: Point the compiler at the shared default**

In `src/lib/omnibar-compiler.ts`, replace the local `defaultDisplay` (lines 57–68) with an import:

```ts
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
// delete the local `const defaultDisplay: DisplaySettings = {...}`
```

And change line 74:

```ts
const display: DisplaySettings = { ...DEFAULT_DISPLAY_SETTINGS };
```

- [ ] **Step 6: Run existing compiler tests**

Run: `npm test -- omnibar-compiler`
Expected: PASS (defaults unchanged: list/showFavicon/showTitle true, description/rating false, tags true)

- [x] **Step 7: Commit**

```bash
git add src/lib/display-defaults.ts src/lib/display-defaults.test.ts src/lib/omnibar-compiler.ts
git commit -m "refactor: single DEFAULT_DISPLAY_SETTINGS shared by compiler"
```

---

### Task 2: Schema + safe-column for omnibarTokens

**Files:**
- Modify: `src/db/schema.ts:143-178`
- Modify: `src/lib/db.ts:164-169`

- [ ] **Step 1: Add column to Drizzle schema**

In `src/db/schema.ts`, inside `smartCollections`, after `filterRules` (line 152) add:

```ts
    omnibarTokens: text("omnibar_tokens", { mode: "json" })
      .notNull()
      .default("[]"),
```

- [ ] **Step 2: Add runtime safe-column**

In `src/lib/db.ts`, in the `smart_collections` block of `safeColumns` (after line 169) add:

```ts
    ["smart_collections", "omnibar_tokens", "TEXT NOT NULL DEFAULT '[]'"],
```

- [ ] **Step 3: Generate migration**

Run: `npm run db:generate`
Expected: a new file under `src/db/migrations/` adding `omnibar_tokens`.

- [ ] **Step 4: Verify boot adds column**

Run: `npm run dev` then stop it. Check console for no schema errors (the safe-column ALTER is idempotent).

- [ ] **Step 5: Commit**

```bash
git add src/db/schema.ts src/lib/db.ts src/db/migrations
git commit -m "feat(db): add omnibar_tokens column to smart_collections"
```

---

### Task 3: API + preload accept and return omnibarTokens

**Files:**
- Modify: `src/app/api/collections/route.ts`
- Modify: `src/app/api/collections/[id]/route.ts:44-58`
- Modify: `src/app/api/preload/route.ts:63-77`

- [ ] **Step 1: POST accepts omnibarTokens + shared default display**

Replace `src/app/api/collections/route.ts` POST body handling:

```ts
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { smartCollections } from "@/db/schema";
import { eq } from "drizzle-orm";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";

const TEMP_USER_ID = "dev-user";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { name, description, filterRules, displaySettings, layoutPosition, omnibarTokens } = body;

  if (!name || !filterRules) {
    return NextResponse.json(
      { error: "name and filterRules are required" },
      { status: 400 }
    );
  }

  const collection = db
    .insert(smartCollections)
    .values({
      userId: TEMP_USER_ID,
      name,
      description: description ?? null,
      filterRules,
      displaySettings: displaySettings ?? DEFAULT_DISPLAY_SETTINGS,
      layoutPosition: layoutPosition ?? null,
      omnibarTokens: Array.isArray(omnibarTokens) ? omnibarTokens : [],
    })
    .returning()
    .get();

  return NextResponse.json(collection, { status: 201 });
}

export async function GET() {
  const collections = db
    .select()
    .from(smartCollections)
    .where(eq(smartCollections.userId, TEMP_USER_ID))
    .all();

  return NextResponse.json({ collections });
}
```

- [ ] **Step 2: PATCH allows omnibarTokens**

In `src/app/api/collections/[id]/route.ts`, add `"omnibarTokens"` to `allowedFields` (line 45-52):

```ts
  const allowedFields = [
    "name",
    "description",
    "filterRules",
    "displaySettings",
    "layoutPosition",
    "omnibarTokens",
    "isPinned",
  ] as const;
```

- [ ] **Step 3: Preload returns parsed omnibarTokens**

In `src/app/api/preload/route.ts`, extend the collections map (line 67-72):

```ts
      collections: allCollections.map((c) => ({
        ...c,
        filterRules: normalizeJson(c.filterRules),
        displaySettings: normalizeJson(c.displaySettings),
        layoutPosition: c.layoutPosition ? normalizeJson(c.layoutPosition) : null,
        omnibarTokens: c.omnibarTokens ? normalizeJson(c.omnibarTokens) : [],
      })),
```

- [ ] **Step 4: Manual smoke**

Run: `npm run dev`, then in the browser devtools console:

```js
await fetch("/api/collections", {method:"POST",headers:{"Content-Type":"application/json"},
  body: JSON.stringify({ name:"tok-test", filterRules:{}, displaySettings:{}, omnibarTokens:[{type:"sort",id:"1",field:"title",direction:"asc"}] })
}).then(r=>r.json())
```

Expected: response includes `omnibarTokens` as an array. Then `await fetch("/api/preload").then(r=>r.json())` shows the collection with `omnibarTokens` array. Delete it afterward via DELETE.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/collections/route.ts "src/app/api/collections/[id]/route.ts" src/app/api/preload/route.ts
git commit -m "feat(api): persist and return omnibarTokens on collections"
```

---

### Task 4: Client CollectionRecord + context carry omnibarTokens

**Files:**
- Modify: `src/lib/starboard-db.ts:26-35`
- Modify: `src/lib/starboard-context.tsx:43-52,111-121,355-405`

- [ ] **Step 1: Add field to CollectionRecord**

In `src/lib/starboard-db.ts`, extend `CollectionRecord` (lines 26-35):

```ts
import type {
  FilterRules,
  DisplaySettings,
  LayoutPosition,
  LinkSource,
} from "@/types";
import type { OmnibarToken } from "@/types/omnibar";

export type CollectionRecord = {
  id: string;
  name: string;
  description: string | null;
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
  omnibarTokens: OmnibarToken[];
  layoutPosition: LayoutPosition | null;
  createdAt: string;
  updatedAt: string;
};
```

- [ ] **Step 2: Context SmartCollection + mapper carry tokens**

In `src/lib/starboard-context.tsx`, add to `SmartCollection` (lines 43-52) and `collectionToData` (111-121):

```ts
import type { OmnibarToken } from "@/types/omnibar";

export type SmartCollection = {
  id: string;
  name: string;
  description: string | null;
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
  omnibarTokens: OmnibarToken[];
  layoutPosition: LayoutPosition | null;
  createdAt: Date;
  updatedAt: Date;
};
```

```ts
function collectionToData(c: any): SmartCollection {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    filterRules: c.filterRules,
    displaySettings: c.displaySettings,
    omnibarTokens: Array.isArray(c.omnibarTokens) ? c.omnibarTokens : [],
    layoutPosition: c.layoutPosition,
    createdAt: new Date(c.createdAt),
    updatedAt: new Date(c.updatedAt),
  };
}
```

- [ ] **Step 3: createCollection optimistic-first + tokens**

Replace `createCollection` (lines 355-385) so the TanStack insert happens immediately with a temp id, then reconcile with the server id:

```ts
  const createCollection = useCallback(async (payload: {
    name: string;
    filterRules: FilterRules;
    displaySettings: DisplaySettings;
    omnibarTokens: OmnibarToken[];
    description?: string | null;
  }) => {
    const tempId = crypto.randomUUID();
    const now = new Date().toISOString();
    collectionsCollection.insert({
      id: tempId,
      name: payload.name,
      description: payload.description ?? null,
      filterRules: payload.filterRules,
      displaySettings: payload.displaySettings,
      omnibarTokens: payload.omnibarTokens,
      layoutPosition: null,
      createdAt: now,
      updatedAt: now,
    });
    persistEssentialsToLocalStorage();

    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const created = await res.json();
      // Swap temp id for server id.
      collectionsCollection.delete(tempId);
      collectionsCollection.insert({
        id: created.id,
        name: created.name,
        description: created.description ?? null,
        filterRules: payload.filterRules,
        displaySettings: payload.displaySettings,
        omnibarTokens: payload.omnibarTokens,
        layoutPosition: created.layoutPosition ?? null,
        createdAt: created.createdAt ? new Date(created.createdAt * 1000 || created.createdAt).toISOString() : now,
        updatedAt: now,
      });
      persistEssentialsToLocalStorage();
      return created;
    } catch (e) {
      console.error("[createCollection] failed", e);
      return { id: tempId };
    }
  }, []);
```

- [ ] **Step 4: updateCollection optimistic-first + tokens**

Replace `updateCollection` (lines 387-405):

```ts
  const updateCollection = useCallback(async (id: string, payload: {
    name?: string;
    filterRules?: FilterRules;
    displaySettings?: DisplaySettings;
    omnibarTokens?: OmnibarToken[];
    description?: string | null;
  }) => {
    collectionsCollection.update(id, (draft) => {
      if (payload.name !== undefined) draft.name = payload.name;
      if (payload.description !== undefined) draft.description = payload.description;
      if (payload.filterRules !== undefined) draft.filterRules = payload.filterRules;
      if (payload.displaySettings !== undefined) draft.displaySettings = payload.displaySettings;
      if (payload.omnibarTokens !== undefined) draft.omnibarTokens = payload.omnibarTokens;
      draft.updatedAt = new Date().toISOString();
    });
    persistEssentialsToLocalStorage();

    try {
      const res = await fetch(`/api/collections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return await res.json();
    } catch (e) {
      console.error("[updateCollection] failed", e);
      return null;
    }
  }, []);
```

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: No new errors referencing `omnibarTokens`. (Pre-existing `any` payload signatures on the interface at lines 81-82 should be narrowed to match; update the interface signatures to the concrete payload types above.)

- [ ] **Step 6: Commit**

```bash
git add src/lib/starboard-db.ts src/lib/starboard-context.tsx
git commit -m "feat(collections): carry omnibarTokens; optimistic create/update"
```

---

## Phase 2 — Search session hook + resume wiring

**Key insight:** `Omnibar` already accepts `initialTokens`, `onChange({filters,display})`, and `onTokensChange(tokens)`. `initialTokens` is only read on mount (`useState(initialTokens ?? [])` at `omnibar.tsx:109`). So resume works by (a) passing the collection's tokens as `initialTokens`, and (b) remounting the Omnibar with a `key` when the session changes. No controlled rewrite of the DnD internals is needed.

- **Live results** come from `onChange` (includes live typed text) → `filters`/`display`.
- **Persisted source of truth** is `onTokensChange` (committed pills, no live text) → `tokens`.
- **Dirty** = committed `tokens` differ from the snapshot taken when the session opened, or name changed.

### Task 5: Search session state core + hook

The repo's vitest runs in a **node** environment and only includes `src/**/*.test.ts` (see `vitest.config.ts`). There is no jsdom / testing-library. So we split the logic into a **pure, node-testable state core** (`search-session-core.ts`) and a thin React `useSearchSession` hook that wraps it. All behavior is unit-tested against the pure core; the hook is a trivial `useReducer` shell.

**Files:**
- Create: `src/lib/search-session-core.ts` (pure reducer + selectors)
- Create: `src/lib/search-session-core.test.ts`
- Create: `src/hooks/use-search-session.ts` (React wrapper)

- [ ] **Step 1: Write the failing test (pure core)**

```ts
// src/lib/search-session-core.test.ts
import { describe, it, expect } from "vitest";
import {
  initialSessionState,
  sessionReducer,
  isDirty,
  buildSavePayload,
  type SessionState,
} from "./search-session-core";
import type { OmnibarToken } from "@/types/omnibar";

const sortAsc: OmnibarToken = { type: "sort", id: "s1", field: "title", direction: "asc" };

function open(state: SessionState, tokens: OmnibarToken[], name: string, id: string | null): SessionState {
  return sessionReducer(state, id
    ? { kind: "editCollection", id, name, tokens }
    : { kind: "enterSearch" });
}

describe("search-session-core", () => {
  it("starts closed and clean", () => {
    const s = initialSessionState();
    expect(s.searchMode).toBe(false);
    expect(s.editingId).toBeNull();
    expect(isDirty(s)).toBe(false);
  });

  it("enterSearch opens with empty tokens", () => {
    const s = sessionReducer(initialSessionState(), { kind: "enterSearch" });
    expect(s.searchMode).toBe(true);
    expect(s.editingId).toBeNull();
    expect(s.tokens).toEqual([]);
    expect(s.sessionKey).toBe(1);
  });

  it("editCollection loads tokens, clean until changed", () => {
    const s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    expect(s.searchMode).toBe(true);
    expect(s.editingId).toBe("c1");
    expect(s.tokens).toEqual([sortAsc]);
    expect(s.collectionName).toBe("Reading");
    expect(isDirty(s)).toBe(false);
  });

  it("changing tokens marks dirty", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "setTokens", tokens: [] });
    expect(isDirty(s)).toBe(true);
  });

  it("changing name marks dirty", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "setName", name: "Later" });
    expect(isDirty(s)).toBe(true);
  });

  it("requestExit opens modal when dirty, resets when clean", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "setTokens", tokens: [] });
    s = sessionReducer(s, { kind: "requestExit" });
    expect(s.exitModalOpen).toBe(true);
    expect(s.searchMode).toBe(true);

    s = sessionReducer(s, { kind: "confirmExit" });
    expect(s.exitModalOpen).toBe(false);
    expect(s.searchMode).toBe(false);
    expect(s.editingId).toBeNull();
  });

  it("requestExit on a clean session resets immediately", () => {
    let s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    s = sessionReducer(s, { kind: "requestExit" });
    expect(s.searchMode).toBe(false);
    expect(s.exitModalOpen).toBe(false);
  });

  it("buildSavePayload compiles rules + carries tokens", () => {
    const s = sessionReducer(initialSessionState(), {
      kind: "editCollection", id: "c1", name: "Reading", tokens: [sortAsc],
    });
    const payload = buildSavePayload(s, "Reading");
    expect(payload.omnibarTokens).toEqual([sortAsc]);
    expect(payload.filterRules).toBeDefined();
    expect(payload.displaySettings).toBeDefined();
    expect(payload.filterRules.sort).toEqual({ field: "title", direction: "asc" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- search-session-core`
Expected: FAIL "Cannot find module './search-session-core'".

- [ ] **Step 3: Implement the pure core**

```ts
// src/lib/search-session-core.ts
import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types";
import { compileTokens } from "@/lib/omnibar-compiler";

export type SessionState = {
  searchMode: boolean;
  editingId: string | null;
  collectionName: string;
  tokens: OmnibarToken[];
  /** Serialized committed tokens + name captured when the session opened. */
  snapshot: { tokens: string; name: string };
  sessionKey: number;
  exitModalOpen: boolean;
  saveModalOpen: boolean;
};

export type SessionAction =
  | { kind: "enterSearch" }
  | { kind: "editCollection"; id: string; name: string; tokens: OmnibarToken[] }
  | { kind: "setTokens"; tokens: OmnibarToken[] }
  | { kind: "setName"; name: string }
  | { kind: "requestExit" }
  | { kind: "confirmExit" }
  | { kind: "cancelExit" }
  | { kind: "openSaveModal" }
  | { kind: "closeSaveModal" }
  | { kind: "reset" };

export type SavePayload = {
  name: string;
  omnibarTokens: OmnibarToken[];
  filterRules: FilterRules;
  displaySettings: DisplaySettings;
};

const serialize = (tokens: OmnibarToken[]) => JSON.stringify(tokens);

export function initialSessionState(): SessionState {
  return {
    searchMode: false,
    editingId: null,
    collectionName: "",
    tokens: [],
    snapshot: { tokens: "[]", name: "" },
    sessionKey: 0,
    exitModalOpen: false,
    saveModalOpen: false,
  };
}

export function isDirty(s: SessionState): boolean {
  return serialize(s.tokens) !== s.snapshot.tokens || s.collectionName !== s.snapshot.name;
}

export function buildSavePayload(s: SessionState, name: string): SavePayload {
  const compiled = compileTokens(s.tokens);
  return {
    name,
    omnibarTokens: s.tokens,
    filterRules: compiled.filters,
    displaySettings: compiled.display,
  };
}

function closed(prev: SessionState): SessionState {
  return {
    ...initialSessionState(),
    sessionKey: prev.sessionKey, // keep key monotonic; open actions bump it
  };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.kind) {
    case "enterSearch":
      return {
        ...state,
        searchMode: true,
        editingId: null,
        collectionName: "",
        tokens: [],
        snapshot: { tokens: "[]", name: "" },
        sessionKey: state.sessionKey + 1,
        exitModalOpen: false,
        saveModalOpen: false,
      };
    case "editCollection":
      return {
        ...state,
        searchMode: true,
        editingId: action.id,
        collectionName: action.name,
        tokens: action.tokens,
        snapshot: { tokens: serialize(action.tokens), name: action.name },
        sessionKey: state.sessionKey + 1,
        exitModalOpen: false,
        saveModalOpen: false,
      };
    case "setTokens":
      return { ...state, tokens: action.tokens };
    case "setName":
      return { ...state, collectionName: action.name };
    case "requestExit":
      return isDirty(state) ? { ...state, exitModalOpen: true } : closed(state);
    case "confirmExit":
      return closed(state);
    case "cancelExit":
      return { ...state, exitModalOpen: false };
    case "openSaveModal":
      return { ...state, saveModalOpen: true };
    case "closeSaveModal":
      return { ...state, saveModalOpen: false };
    case "reset":
      return closed(state);
    default:
      return state;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- search-session-core`
Expected: PASS (all cases)

- [ ] **Step 5: Implement the React hook wrapper**

```ts
// src/hooks/use-search-session.ts
"use client";

import { useCallback, useMemo, useReducer } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import { compileTokens } from "@/lib/omnibar-compiler";
import {
  initialSessionState,
  sessionReducer,
  isDirty as isDirtyCore,
  buildSavePayload,
  type SavePayload,
} from "@/lib/search-session-core";

type SessionCollection = { id: string; name: string; omnibarTokens: OmnibarToken[] };

type Options = {
  getCollection: (id: string) => SessionCollection | null;
  onCreate: (payload: SavePayload) => Promise<void>;
  onUpdate: (id: string, payload: SavePayload) => Promise<void>;
};

export function useSearchSession(opts: Options) {
  const { getCollection, onCreate, onUpdate } = opts;
  const [state, dispatch] = useReducer(sessionReducer, undefined, initialSessionState);

  const { filters, display } = useMemo(() => compileTokens(state.tokens), [state.tokens]);
  const isDirty = useMemo(() => isDirtyCore(state), [state]);

  const enterSearch = useCallback(() => dispatch({ kind: "enterSearch" }), []);
  const editCollection = useCallback((id: string) => {
    const col = getCollection(id);
    dispatch({ kind: "editCollection", id, name: col?.name ?? "", tokens: col?.omnibarTokens ?? [] });
  }, [getCollection]);
  const setTokens = useCallback((tokens: OmnibarToken[]) => dispatch({ kind: "setTokens", tokens }), []);
  const setCollectionName = useCallback((name: string) => dispatch({ kind: "setName", name }), []);
  const requestExit = useCallback(() => dispatch({ kind: "requestExit" }), []);
  const confirmExit = useCallback(() => {
    dispatch({ kind: "confirmExit" });
    if (typeof window !== "undefined" && window.location.search.includes("edit=")) {
      window.history.replaceState({}, "", "/");
    }
  }, []);
  const cancelExit = useCallback(() => dispatch({ kind: "cancelExit" }), []);
  const openSaveModal = useCallback(() => dispatch({ kind: "openSaveModal" }), []);
  const closeSaveModal = useCallback(() => dispatch({ kind: "closeSaveModal" }), []);
  const reset = useCallback(() => dispatch({ kind: "reset" }), []);

  const save = useCallback(async (name: string) => {
    const payload = buildSavePayload(state, name);
    if (state.editingId) await onUpdate(state.editingId, payload);
    else await onCreate(payload);
    dispatch({ kind: "reset" });
  }, [state, onCreate, onUpdate]);

  // For the omnibar-focus path that force-opens search without resetting tokens.
  const setSearchMode = useCallback((on: boolean) => {
    if (on && !state.searchMode) dispatch({ kind: "enterSearch" });
    else if (!on) dispatch({ kind: "reset" });
  }, [state.searchMode]);

  return {
    searchMode: state.searchMode,
    editingId: state.editingId,
    collectionName: state.collectionName,
    tokens: state.tokens,
    sessionKey: state.sessionKey,
    exitModalOpen: state.exitModalOpen,
    saveModalOpen: state.saveModalOpen,
    filters, display, isDirty,
    enterSearch, editCollection, setTokens, setCollectionName,
    requestExit, confirmExit, cancelExit, save, reset,
    openSaveModal, closeSaveModal, setSearchMode,
  };
}
```

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors in the new files.

- [ ] **Step 7: Commit**

```bash
git add src/lib/search-session-core.ts src/lib/search-session-core.test.ts src/hooks/use-search-session.ts
git commit -m "feat: search session state core + useSearchSession hook"
```

---

### Task 6: Wire page.tsx to useSearchSession (resume + exit UX)

**Files:**
- Modify: `src/app/page.tsx` (state block 419-448, effects 531-572, handlers 574-713, header/omnibar 861-991, modals 1140-1163)
- Modify: `src/components/collection-card.tsx:33` (onEdit signature already `(id) => void`)

This task replaces the ad-hoc search state with the hook and fixes resume. Do it in small edits.

- [x] **Step 1: Import hook + shared default**

At top of `src/app/page.tsx` add:

```ts
import { useSearchSession } from "@/hooks/use-search-session";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
import { collectionsCollection } from "@/lib/starboard-db";
```

(`collectionsCollection` is already imported for reads elsewhere; ensure a single import line.)

- [x] **Step 2: Instantiate the session, remove old search state**

Delete these local states (lines ~419-431): `searchMode`, `editingId`, `searchFilters`, `searchDisplay`, `collectionName`, `hasEditChanges`, `showUnsavedModal`, `hasTokens`, `isModalOpen`, `saving`. Replace with:

```ts
  const session = useSearchSession({
    getCollection: (id) => {
      const c = collectionsCollection.get(id);
      return c ? { id: c.id, name: c.name, omnibarTokens: c.omnibarTokens ?? [] } : null;
    },
    onCreate: async (payload) => { await createCollection(payload); },
    onUpdate: async (id, payload) => { await updateCollection(id, payload); },
  });

  const searchMode = session.searchMode;
  const editingId = session.editingId;
  const collectionName = session.collectionName;

  // Live filters/display for results: compiled committed tokens + live typed text.
  // The Omnibar reports the live-compiled result via onChange; we hold it here.
  const [liveFilters, setLiveFilters] = useState<FilterRules>({});
  const [liveDisplay, setLiveDisplay] = useState<DisplaySettings>(DEFAULT_DISPLAY_SETTINGS);
  const searchFilters = liveFilters;
  const searchDisplay = liveDisplay;
```

- [x] **Step 3: Keep debounce on liveFilters**

The existing debounce (lines 438-448) should now depend on `liveFilters`:

```ts
  const [debouncedFilters, setDebouncedFilters] = useState<FilterRules>({});
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedFilters(liveFilters), 80);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [liveFilters]);
```

- [x] **Step 4: Replace omnibar change handler**

Remove `handleOmnibarChange`, `handleTokensChange`, `toggleTag`, `toggleSource`, `toggleDisplay`, `handleSave`, `handleModalSave`, `handleSaveClick`, `exitSearch`, `doExitSearch`, `handleContentClick`, the two edit-load effects (531-572), and the `?edit=` mount effect if you fold it in. Add:

```ts
  const handleOmnibarChange = useCallback(
    ({ filters, display }: { filters: FilterRules; display: DisplaySettings }) => {
      setLiveFilters(filters);
      setLiveDisplay(display);
    },
    []
  );

  const handleTokensChange = useCallback((tokens: OmnibarToken[]) => {
    session.setTokens(tokens);
  }, [session]);

  const handleEditCollection = useCallback((id: string) => {
    session.editCollection(id);
  }, [session]);

  // Deep link ?edit=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");
    if (editId) session.editCollection(editId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
```

Add the import: `import type { OmnibarToken } from "@/types/omnibar";`

- [x] **Step 5: Escape triggers requestExit**

Replace the Escape effect (551-558):

```ts
  useEffect(() => {
    if (!searchMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !session.saveModalOpen) session.requestExit();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [searchMode, session]);
```

- [x] **Step 6: Remove click-outside exit**

Delete the `onClick={handleContentClick}` on the content wrapper (line 861) and the click handler on line ~866-870. Search is now left only via the back button, the Escape key, or Save. Keep the back-arrow button calling `session.requestExit`:

At the back button (lines ~880-890) set `onClick={() => session.requestExit()}`.

- [x] **Step 7: Save button opens the modal**

Save button (line 931): `onClick={() => session.openSaveModal()}`. Label uses `editingId ? "Update" : "Save"` (unchanged).

- [x] **Step 8: Omnibar props — controlled resume via remount key**

Replace the `<Omnibar .../>` (lines 910-924):

```tsx
              <Omnibar
                key={session.sessionKey}
                initialTokens={editingId ? (collectionsCollection.get(editingId)?.omnibarTokens ?? []) : []}
                searchbarRef={searchbarRef}
                active={searchMode}
                onChange={handleOmnibarChange}
                onSearchModeChange={(active) => { if (active && !searchMode) session.setSearchMode(true); }}
                onTokensChange={handleTokensChange}
                totalCount={searchMode ? searchTotal : undefined}
                activeAreaRef={headerRef}
                isModalOpen={session.saveModalOpen}
                className="w-full max-w-2xl"
                glassStyle={glass}
                dynamicSuggestions={omnibarSuggestions}
              />
```

- [x] **Step 9: Save + unsaved modals**

`SaveCollectionModal` takes `open` (not `isOpen`) and requires `glassStyle`. Replace its usage (lines ~1157-1165):

```tsx
      <SaveCollectionModal
        open={session.saveModalOpen}
        initialName={editingId && collectionName ? collectionName : ""}
        isEditing={!!editingId}
        onSave={async (name) => { await session.save(name); }}
        onClose={() => session.closeSaveModal()}
        glassStyle={glass}
      />
```

Note: the modal already calls `onClose()` internally after a successful `onSave`, and `session.save` also resets the session. That is safe — `closeSaveModal`/`reset` are idempotent.

The unsaved-changes modal is inline markup (lines ~1126-1155). Keep the markup; change its gate and buttons to the session:
- Gate `{session.exitModalOpen && (` instead of `{showUnsavedModal && (`
- "Stay" button `onClick={() => session.cancelExit()}`
- "Leave" button `onClick={() => session.confirmExit()}`

- [x] **Step 10: Delete now-dead constants**

Remove `sortOptions` (67-72), `sourceOptions` (74-81), `availableTags` (505-510), `editLoading`/`searchLoading` constants, and `defaultFilters` if no longer referenced. Keep `defaultDisplay` only if still used by `CollectionGrid`; otherwise replace its uses with `DEFAULT_DISPLAY_SETTINGS`.

- [x] **Step 11: Type-check + run all tests**

Run: `npx tsc --noEmit && npm test`
Expected: No type errors; all unit tests pass.

- [x] **Step 12: Manual QA (resume)**

Run: `npm run dev`.
1. Type `sort:title`, add `tag:foo`, `view:list` → results update.
2. Click Save → name "QA1" → saved, exits.
3. Click the gear on QA1 → search opens with the same three pills, results match. ✅
4. Change sort to `visits` → Save (Update) → reopen → shows `visits`. ✅
5. Change a pill → press Escape → unsaved modal appears → Cancel keeps you in; Discard exits. ✅
6. Click empty dashboard area while searching → stays in search. ✅

- [x] **Step 13: Commit**

```bash
git add src/app/page.tsx src/components/collection-card.tsx
git commit -m "feat(search): resume smart collections via session hook; harden exit UX"
```

---

## Phase 3 — Omnibar / filter completeness


**QA result (automated, browser):** Verified end-to-end with browser automation on :3003 —
save creates collection with omnibarTokens + filterRules; gear resume restores pills and results;
Escape clean-exits when unmodified; dirty Escape shows Stay/Leave modal (both paths work);
deep-link `?edit=<id>` resumes the session; Update persists modified tokens. Found & fixed one bug:
an infinite render loop caused by unstable callback identities. `session` (a fresh object per render)
was in the dep array of `handleTokensChange`/`handleEditCollection` (`[session]`), so the Omnibar's
`onTokensChange` effect re-dispatched on every render. Fix: depend on the hook's stable callbacks
(`session.setTokens`/`session.editCollection`, which are `useCallback([])`) and pass stable
`getCollection`/`onCreate`/`onUpdate` (also `useCallback`-wrapped) into `useSearchSession`. Renders
settle at ~14 after fix (was unbounded, 858→1454 in 3s). Note: harness click_at_xy does not focus
inputs; the browser window must be focused (`Page.bringToFront`) for focus-driven flows.
### Task 7: Field-specific text matching (domain/title/url/notes)

Today `compileTokens` collapses every text token into `filters.textQuery`, and `matchLink` only searches title + description. Saved `domain:` / `url:` / `title:` / `notes:` pills therefore don't mean what they say. Add structured text filters.

**Files:**
- Modify: `src/types/index.ts:70-89` (FilterRules)
- Modify: `src/lib/omnibar-compiler.ts:83-160`
- Modify: `src/lib/starboard-db.ts:420-480` (matchLink)
- Test: `src/lib/starboard-db.test.ts`

- [x] **Step 1: Write failing match tests**

Add to `src/lib/starboard-db.test.ts`:

```ts
describe("field-specific text filters", () => {
  beforeEach(() => { initCollections(); invalidateLinkFacetIndexes(); });

  it("domain filter matches hostname only", () => {
    hydrateLinks([
      makeLink("1", { url: "https://news.ycombinator.com/item?id=1", title: "HN" }),
      makeLink("2", { url: "https://example.com/ycombinator", title: "Other" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "domain", value: "ycombinator" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });

  it("title filter matches title only, not url", () => {
    hydrateLinks([
      makeLink("1", { url: "https://a.com", title: "React Router" }),
      makeLink("2", { url: "https://react.dev", title: "Docs" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "title", value: "react" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });

  it("url filter matches full url", () => {
    hydrateLinks([
      makeLink("1", { url: "https://a.com/path/deep", title: "A" }),
      makeLink("2", { url: "https://b.com", title: "B" }),
    ]);
    const { links } = searchLinksRaw({ textFilters: [{ field: "url", value: "deep" }] } as any, -1, 0);
    expect(links.map((l) => l.id)).toEqual(["1"]);
  });
});
```

- [x] **Step 2: Run to verify fail**

Run: `npm test -- starboard-db`
Expected: FAIL (textFilters unrecognized → both links returned).

- [x] **Step 3: Extend FilterRules type**

In `src/types/index.ts`, add to `FilterRules` (after `textQuery?`):

```ts
  /** Field-scoped text filters (AND-combined). `notes` matches description. */
  textFilters?: { field: "title" | "url" | "domain" | "notes"; value: string }[];
```

- [x] **Step 4: Compile field text tokens into textFilters**

In `src/lib/omnibar-compiler.ts`, change the `text-search` case to split by field:

```ts
      case "text-search":
        if (token.field === "global") {
          textQueries.push(token.value);
        } else {
          if (!filters.textFilters) filters.textFilters = [];
          const field = token.field === "tag" ? null : token.field; // tags handled elsewhere
          if (field) filters.textFilters.push({ field, value: token.value });
        }
        break;
```

(Global text still goes to `textQuery`. The `tag` field is never produced by `paramToToken` for text — tags use `tag-filter` — so the guard is defensive.)

- [x] **Step 5: Implement matching in matchLink**

In `src/lib/starboard-db.ts`, after the existing `textQuery` block (line 437) add:

```ts
  if (filters.textFilters && filters.textFilters.length > 0) {
    for (const tf of filters.textFilters) {
      const needle = tf.value.trim().toLowerCase();
      if (!needle) continue;
      let hay = "";
      switch (tf.field) {
        case "title": hay = link.title ?? ""; break;
        case "url": hay = link.url ?? ""; break;
        case "domain":
          try { hay = new URL(link.url).hostname; } catch { hay = link.url ?? ""; }
          break;
        case "notes": hay = link.description ?? ""; break;
      }
      if (!hay.toLowerCase().includes(needle)) return false;
    }
  }
```

- [x] **Step 6: Run tests**

Run: `npm test -- starboard-db`
Expected: PASS (new field tests + existing).

- [x] **Step 7: Verify round-trip in compiler**

Add to `src/lib/omnibar-compiler.test.ts`:

```ts
import { paramToToken, findParamByKey } from "./omnibar-parameters";

it("domain token compiles to a domain textFilter", () => {
  const p = findParamByKey("domain")!;
  const tok = paramToToken(p, "github.com")!;
  const { filters } = compileTokens([tok]);
  expect(filters.textFilters).toEqual([{ field: "domain", value: "github.com" }]);
  expect(filters.textQuery).toBeUndefined();
});
```

Run: `npm test -- omnibar-compiler`
Expected: PASS

- [x] **Step 8: Commit**

```bash
git add src/types/index.ts src/lib/omnibar-compiler.ts src/lib/starboard-db.ts src/lib/starboard-db.test.ts src/lib/omnibar-compiler.test.ts
git commit -m "feat(search): field-specific text filters (domain/title/url/notes)"
```

---

### Task 8: Rating omnibar param + last_visited sort value

**Files:**
- Modify: `src/lib/omnibar-parameters.ts:39-82,119-131,160-255,257-286`
- Test: `src/lib/omnibar-parameters.test.ts`

- [x] **Step 1: Write failing tests**

Add to `src/lib/omnibar-parameters.test.ts`:

```ts
import { findParamByKey, paramToToken, tokenToParam } from "./omnibar-parameters";

it("rating param builds a rating-filter token with a min", () => {
  const p = findParamByKey("rating");
  expect(p).toBeTruthy();
  const tok = paramToToken(p!, "4+") as any;
  expect(tok.type).toBe("rating-filter");
  expect(tok.min).toBe(4);
  expect(tok.facetName).toBe("rating");
});

it("rating token round-trips back to key/value", () => {
  const p = findParamByKey("rating")!;
  const tok = paramToToken(p, "3+")!;
  expect(tokenToParam(tok)).toEqual({ key: "rating", value: "3+" });
});

it("sort visited maps to last_visited", () => {
  const p = findParamByKey("sort")!;
  const tok = paramToToken(p, "visited") as any;
  expect(tok.field).toBe("last_visited");
});
```

- [x] **Step 2: Run to verify fail**

Run: `npm test -- omnibar-parameters`
Expected: FAIL (no `rating` param; `visited` sort unmapped).

- [x] **Step 3: Add rating param + sort option**

In `OMNIBAR_PARAMS` (after the `visits` numeric entry, line 81) add:

```ts
  { key: "rating", label: "Rating", aliases: ["stars"], valueType: "numeric", options: [
      { value: "5", label: "5 stars" },
      { value: "4+", label: "4 or more" },
      { value: "3+", label: "3 or more" },
    ], restrict: false, allowMultiple: false, category: "filter", placeholder: "e.g. 4+" },
```

In the `sort` param options (lines 42-47) add:

```ts
      { value: "visited", label: "Last visited" },
```

- [x] **Step 4: Map sort value ↔ field**

In `SORT_FIELD_MAP` (119-124) add `visited: "last_visited"`. In `SORT_VALUE_MAP` (125-131) change `last_visited: "visits"` to `last_visited: "visited"`.

- [x] **Step 5: paramToToken rating case**

In `paramToToken`, add a case before `default` (near line 251):

```ts
    case "rating": {
      const raw = value;
      let min: number | undefined;
      let max: number | undefined;
      const range = raw.match(/^(\d+)\s*-\s*(\d+)$/);
      if (range) { min = parseInt(range[1], 10); max = parseInt(range[2], 10); }
      else if (raw.endsWith("+")) { min = parseInt(raw.slice(0, -1), 10); }
      else {
        const n = parseInt(raw, 10);
        if (Number.isNaN(n)) return null;
        min = n; max = n;
      }
      if (min === undefined && max === undefined) return null;
      const token: RatingFilterToken = {
        type: "rating-filter", id, facetName: "rating",
        ...(min !== undefined && { min }),
        ...(max !== undefined && { max }),
        negated: false, displayMode: "5-star",
      };
      return token;
    }
```

Add `RatingFilterToken` to the type import block (lines 104-115).

- [x] **Step 6: tokenToParam rating case**

In `tokenToParam`, add before `default`:

```ts
    case "rating-filter": {
      if (token.min !== undefined && token.max === undefined) return { key: "rating", value: `${token.min}+` };
      if (token.min !== undefined && token.max !== undefined && token.min === token.max) return { key: "rating", value: `${token.min}` };
      if (token.min !== undefined && token.max !== undefined) return { key: "rating", value: `${token.min}-${token.max}` };
      return { key: "rating", value: "" };
    }
```

- [x] **Step 7: Run tests**

Run: `npm test -- omnibar-parameters`
Expected: PASS

- [x] **Step 8: Commit**

```bash
git add src/lib/omnibar-parameters.ts src/lib/omnibar-parameters.test.ts
git commit -m "feat(omnibar): rating filter param + last_visited sort"
```

---

## Phase 4 — P0 bugfixes

### Task 9: Tag add hydrates facet definition + facets reactivity

**Files:**
- Modify: `src/app/api/links/[id]/tags/route.ts:75-90`
- Modify: `src/lib/starboard-context.tsx:538-556`
- Modify: `src/app/page.tsx:450-453,718-728`

- [x] **Step 1: API returns attachment + facetDef**

In `src/app/api/links/[id]/tags/route.ts`, replace the final return (lines 75-90) so the client can hydrate a brand-new facet definition:

```ts
  const attachment = db
    .insert(linkFacets)
    .values({
      linkId,
      facetDefinitionId: tagDef.id,
      userId: TEMP_USER_ID,
    })
    .returning()
    .get();

  db.update(facetDefinitions)
    .set({ useCount: sql`${facetDefinitions.useCount} + 1` })
    .where(eq(facetDefinitions.id, tagDef.id))
    .run();

  return NextResponse.json(
    {
      attachment,
      facetDef: { id: tagDef.id, name: tagDef.name, type: tagDef.type, color: tagDef.color ?? null },
    },
    { status: 201 }
  );
```

- [x] **Step 2: addTag optimistic + insert facet def**

In `src/lib/starboard-context.tsx`, rewrite `addTag` (lines 538-556):

```ts
  const addTag = useCallback(async (linkId: string, tagName: string) => {
    // Optimistic: ensure a facet def exists locally, then attach.
    let facetDef = [...facetsCollection.values()].find(
      (f) => f.name === tagName && f.type === "tag"
    );
    const tempFacetId = facetDef?.id ?? crypto.randomUUID();
    if (!facetDef) {
      facetsCollection.insert({ id: tempFacetId, name: tagName, type: "tag", color: null });
      facetDef = facetsCollection.get(tempFacetId);
    }
    const tempAttachId = crypto.randomUUID();
    linkFacetsCollection.insert({
      id: tempAttachId,
      linkId,
      facetDefinitionId: tempFacetId,
      numericValue: null,
      textContent: null,
    });
    invalidateLinkFacetIndexes();
    notifyLinkFacetChange(linkId);

    try {
      const res = await fetch(`/api/links/${linkId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagName }),
      });
      if (!res.ok) throw new Error("Failed to add tag");
      const { attachment, facetDef: serverDef } = await res.json();
      // Reconcile ids from the server (facet def may have pre-existed).
      if (serverDef && serverDef.id !== tempFacetId) {
        if (!facetsCollection.get(serverDef.id)) {
          facetsCollection.insert({ id: serverDef.id, name: serverDef.name, type: serverDef.type, color: serverDef.color ?? null });
        }
        facetsCollection.delete(tempFacetId);
      }
      linkFacetsCollection.delete(tempAttachId);
      linkFacetsCollection.insert({
        id: attachment.id,
        linkId: attachment.linkId,
        facetDefinitionId: attachment.facetDefinitionId,
        numericValue: null,
        textContent: null,
      });
      invalidateLinkFacetIndexes();
      notifyLinkFacetChange(linkId);
      return attachment;
    } catch (e) {
      console.error("[addTag] failed", e);
      return null;
    }
  }, []);
```

- [x] **Step 3: Fix non-reactive allTags in page**

In `src/app/page.tsx`, replace `allTags` (lines 450-453) to depend on reactive `facets` from context:

```ts
  const allTags = useMemo(
    () => facets.filter((f) => f.type === "tag").map((f) => f.name),
    [facets]
  );
```

Delete the now-redundant `suggestTags` `facetsCollection.values()` memo (718-728) if it duplicated this, and point `omnibarSuggestions` tag source at `allTags`. Keep `suggestDomains` as-is.

- [x] **Step 4: Manual QA**

Run: `npm run dev`.
1. Open a link's edit panel, add a brand-new tag "zzz-new".
2. Confirm the tag chip appears on the link row immediately (no reload).
3. Open the omnibar, type `tag:` → autocomplete lists "zzz-new". ✅
4. Reload → tag persists. ✅

- [x] **Step 5: Commit**

```bash
git add "src/app/api/links/[id]/tags/route.ts" src/lib/starboard-context.tsx src/app/page.tsx
git commit -m "fix(tags): optimistic add + hydrate new facet def; reactive tag list"
```

---

**QA notes (Task 9):** Verified via browser automation on :3003. Added a brand-new tag in the edit panel → chip appears immediately (optimistic). Omnibar `tag:` autocomplete lists the new tag in-session (no reload) and after reload (persists via `/api/preload`). `allTags` snapshot is reactive (`facets` context) — verified facet count 368→369 on add. Cleaned up QA tags (`zzz-new`, `qa-session-2`) from `data/starboard.db` afterwards. The plan's `allTags` (lines 450-453) already matched the target shape; removed the redundant `suggestTags` memo and pointed `omnibarSuggestions` at `allTags`.

### Task 10: backgroundBlur round-trips through settings

**Files:**
- Modify: `src/lib/starboard-db.ts:52-60` (SettingsRecord)
- Modify: `src/lib/starboard-context.tsx:54-61,99-109`
- Modify: `src/app/page.tsx:523-528` (remove `as any`)

- [x] **Step 1: Add backgroundBlur to SettingsRecord**

In `src/lib/starboard-db.ts`:

```ts
export type SettingsRecord = {
  id: string;
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  backgroundBlur: number;
  theme: string;
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
};
```

- [x] **Step 2: Add to SettingsData + mapper**

In `src/lib/starboard-context.tsx`, add `backgroundBlur: number;` to `SettingsData` (54-61) and to `settingsToData` (99-109):

```ts
function settingsToData(s: SettingsRecord | null): SettingsData | null {
  if (!s) return null;
  return {
    backgroundImage: s.backgroundImage,
    backgroundOverlayOpacity: s.backgroundOverlayOpacity,
    backgroundBlur: s.backgroundBlur ?? 0,
    theme: s.theme,
    glassOpacity: s.glassOpacity,
    glassBlur: s.glassBlur,
    glassShadow: s.glassShadow,
  };
}
```

- [x] **Step 3: Remove the `as any` casts in page**

In `src/app/page.tsx` line 527, change `(settingsData as any).backgroundBlur ?? 0` to `settingsData.backgroundBlur ?? 0`. Also fix line 523 `(settingsData as any).glassShadow` → add `glassShadow` to `SettingsData` if not present, or keep glassShadow which already exists on the record; prefer typed access `settingsData.glassShadow`.

- [x] **Step 4: Write a context mapper test**

Create `src/lib/settings-data.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { __test_settingsToData as settingsToData } from "@/lib/starboard-context";

// If settingsToData is not exported, export it under a test-only alias:
//   export const __test_settingsToData = settingsToData;
describe("settingsToData", () => {
  it("carries backgroundBlur", () => {
    const out = settingsToData({
      id: "s1", backgroundImage: null, backgroundOverlayOpacity: 0,
      backgroundBlur: 12, theme: "glass-dark", glassOpacity: 75, glassBlur: 20, glassShadow: 30,
    });
    expect(out?.backgroundBlur).toBe(12);
  });
});
```

Add the export alias at the bottom of `starboard-context.tsx`:

```ts
export const __test_settingsToData = settingsToData;
```

- [x] **Step 5: Run tests**

Run: `npm test -- settings-data`
Expected: PASS

- [x] **Step 6: Manual QA**

Run: `npm run dev` → Settings → set background blur to e.g. 12 → reload → blur persists (not reset to 0). ✅

- [x] **Step 7: Commit**

```bash
git add src/lib/starboard-db.ts src/lib/starboard-context.tsx src/app/page.tsx src/lib/settings-data.test.ts
git commit -m "fix(settings): round-trip backgroundBlur through context types"
```

**QA notes (Task 10):**

**QA notes (Task 10):** Verified via browser automation on :3003. Set background blur to 11px in the modal → panel's "Change Background" pill updated live to "No tint · 11px blur" → saved settings (`sb-settings.backgroundBlur: 11`, `updatedAt` bumped, settings row persisted via `/api/settings`). Reload → blur slider re-reads 11px and the background image layer applies `filter: blur(11px)`. Restored blur to 0 afterwards. Notes: the bg-blur slider lives inside the modal opened by "Change Background", not the settings panel; `hasChanges`/`handleReset` in `settings-panel.tsx:44-57` still omit `backgroundBlur` (reset won't revert blur) — tracked as minor debt. Full suite 7 files / 60 tests pass; `tsc --noEmit` clean.

---

### Task 11: Delete collection from the UI

**Files:**
- Modify: `src/components/collection-card.tsx` (add delete affordance + confirm)
- Modify: `src/app/page.tsx` (pass `onDelete`)

- [x] **Step 1: Add onDelete prop + button**

In `src/components/collection-card.tsx`, add to the props type: `onDelete?: (id: string) => void;`. Near the edit gear, add a small delete button that calls a local confirm then `onDelete(collection.id)`:

```tsx
{onDelete && (
  <button
    type="button"
    title="Delete collection"
    onClick={(e) => {
      e.stopPropagation();
      if (window.confirm(`Delete "${collection.name}"? This cannot be undone.`)) {
        onDelete(collection.id);
      }
    }}
    className="opacity-60 hover:opacity-100 transition-opacity"
  >
    ×
  </button>
)}
```

(Place it next to the existing gear button; match its styling.)

- [x] **Step 2: Wire from page**

In `src/app/page.tsx`, in the `CollectionGrid`/`CollectionCard` render, pass `onDelete={deleteCollection}` (already destructured from `useStarboard()`).

- [x] **Step 3: Manual QA**

Run: `npm run dev` → hover a collection card → click ×  → confirm → card disappears immediately (optimistic) → reload → still gone. ✅

- [x] **Step 4: Commit**

```bash
git add src/components/collection-card.tsx src/app/page.tsx
git commit -m "feat(collections): delete from card with confirm"
```

**QA notes (Task 11):** Verified via browser automation on :3003. Hover a collection card → gear + trash buttons in the header; clicking trash → `confirm` → card disappears immediately (optimistic). `deleteCollection` POST/DELETE persists to the DB and `persistEssentialsToLocalStorage` updates `sb-collections`. Critically, caught and fixed a **pre-existing hydration bug** during QA: the deleted collection resurrected on reload because `bulkLoad` only upserted and never evicted records absent from the fresh preload payload, so the stale IndexedDB cache re-seeded it. Fixed by making `bulkLoad` reconcile (treat incoming preload/cache payloads as authoritative full snapshots and mark missing keys as deletes) — commit `2016219` with 3 regression tests. After a clean-state verify: create → reload (17 cards) → delete (16) → reload stays 16 with zero resurrection across 10s settle. Full suite 7 files / 63 tests pass; `tsc --noEmit` + `npm run build` clean. QA artifacts (`qa-*` collections) removed from DB.

---

## Phase 5 — P1 cleanup

### Task 12: Delete dead server data layer + orphan read APIs

**Files:**
- Delete: `src/lib/data.ts`, `src/lib/actions.ts`, `src/lib/query-builder.ts`
- Delete: `src/app/api/collections/preview/route.ts`, `src/app/api/collections/[id]/links/route.ts`, `src/app/api/search/route.ts`
- Verify: `src/app/api/collections/display/route.ts`

- [x] **Step 1: Confirm no importers**

Run:
```bash
grep -rn "@/lib/data\"\|@/lib/actions\"\|@/lib/query-builder\"" src || echo "no importers"
grep -rn "api/collections/preview\|collections/\[id\]/links\|api/search\|collections/display" src/app src/lib src/components || echo "no callers"
```
Expected: after Phase 1-4, the only hits are the files themselves (and the two API routes that import query-builder, which we are deleting). If `data.ts`/`actions.ts` are referenced anywhere else, stop and reassess.

- [x] **Step 2: Delete the files**

```bash
git rm src/lib/data.ts src/lib/actions.ts src/lib/query-builder.ts
git rm src/app/api/collections/preview/route.ts
git rm "src/app/api/collections/[id]/links/route.ts"
git rm src/app/api/search/route.ts
```

- [x] **Step 3: Handle display route**

Check `src/app/api/collections/display/route.ts`:
```bash
grep -rn "collections/display" src || echo "unused"
```
If unused, `git rm src/app/api/collections/display/route.ts`. If it's the endpoint `saveSettings`/display uses, leave it.

- [x] **Step 4: Type-check + build**

Run: `npx tsc --noEmit && npm run build`
Expected: builds cleanly; no missing-module errors.

- [x] **Step 5: Run full tests**

Run: `npm test`
Expected: PASS (deleting query-builder removes no test we rely on; if a test imported it, delete that test).

- [x] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: remove dead server data layer and orphan read APIs"
```

**QA notes (Task 12):** Grep confirmed no remaining importers/callers: `query-builder` only imported by the files being deleted (`data.ts`, `preview` route, `[id]/links` route); `actions.ts` had zero importers. `/api/search`, `collections/preview`, `collections/[id]/links`, and the orphaned `collections/display` route all had no referrers. Deleted all 7 files (842 lines). `tsc --noEmit` clean after regenerating `.next` types (initial error was stale autogenerated validator for the removed routes; `npm run build` refreshed it). Full suite 7 files / 63 tests pass.

---

### Task 13: Extract DashboardResultsList and CollectionGrid from page.tsx

**Files:**
- Create: `src/components/dashboard-results-list.tsx`
- Create: `src/components/collection-grid.tsx`
- Modify: `src/app/page.tsx`

- [x] **Step 1: Move DashboardResultsList**

Cut the `DashboardResultsList` memo component (page.tsx lines ~83-260) into `src/components/dashboard-results-list.tsx`. Export it. Copy the imports it needs (`memo`, `useVirtualizer`, `LinkItem`, `getLinkItemHeight`, `SIZE_SCALES`, types, `GlassTheme`). Replace `results: any[]` with `results: LinkRecord[]` (import from `@/lib/starboard-db`).

- [x] **Step 2: Move CollectionGrid**

Cut `CollectionGrid` memo (page.tsx lines ~262-360) into `src/components/collection-grid.tsx`. Export it. It depends on `CollectionCard`, `searchLinksRaw`, layout constants (`GRID_MARGIN`, `COL_UNIT`, `REFERENCE_COLS`, `ROW_HEIGHT`) — move those constants too, or pass them as props. Prefer moving the layout constants that are only used by the grid.

- [x] **Step 3: Import both back into page**

```ts
import { DashboardResultsList } from "@/components/dashboard-results-list";
import { CollectionGrid } from "@/components/collection-grid";
```

- [x] **Step 4: Delete remaining dead code**

Remove any now-unused imports in `page.tsx` (`useVirtualizer` if only the moved component used it, etc.). Run `npm run lint` to find unused symbols.

- [x] **Step 5: Type-check, lint, build**

Run: `npx tsc --noEmit && npm run lint && npm run build`
Expected: clean. `page.tsx` should now be well under ~800 lines.

- [x] **Step 6: Manual smoke**

Run: `npm run dev` → dashboard renders collections; entering search renders results; both look identical to before. ✅

- [x] **Step 7: Commit**

```bash
git add src/components/dashboard-results-list.tsx src/components/collection-grid.tsx src/app/page.tsx
git commit -m "refactor(page): extract DashboardResultsList and CollectionGrid"
```

**QA notes (Task 13):** Moved `DashboardResultsList` (results typed as `LinkRecord[]`) into `components/dashboard-results-list.tsx` and `CollectionGrid` into `components/collection-grid.tsx`, relocating the shared layout constants (`GRID_MARGIN`, `COL_UNIT`, `REFERENCE_COLS`, `ROW_HEIGHT`) into the grid module and exporting them for `page.tsx` (all four are used by both). `page.tsx` dropped from 971 → 659 lines. Cleaned unused imports (removed `useVirtualizer`, `getSize`, `LinkItem`/`SIZE_SCALES`, `CollectionCard`, `InboxIcon`, `getFacetStructureVersion` from page; `ROW_HEIGHT` unused in page). `tsc` + `npm run build` + 63 tests pass; browser smoke confirms dashboard renders all 16 collection cards and search renders results after typing a query. Note: `npm run lint` reports 74 pre-existing errors (React Compiler ref/setState-in-effect + `no-explicit-any` debt) across many files incl. untouched ones — not introduced by this change.

---

## Phase 6 — Docs + final verification

### Task 14: Update AGENTS.md and run the full QA checklist

**Files:**
- Modify: `AGENTS.md`

- [x] **Step 1: Document the session model**

Add a short section to `AGENTS.md` under the local-first rules:

```md
### Search Session & Smart Collections
- A smart collection stores `omnibarTokens` (exact pills), plus compiled `filterRules` + `displaySettings`.
- The live search session state lives in `useSearchSession` (`src/hooks/use-search-session.ts`). The Omnibar is seeded via `initialTokens` and remounted with a `key` when the session changes; committed pills flow up via `onTokensChange`.
- Dashboard card previews read `filterRules` through `searchLinksRaw` — they never need tokens.
- Reads stay synchronous from TanStack DB; `searchLinksRaw` is fine for unenriched virtualized lists.
- Exit search only via Back button, Escape, or Save — no click-outside dismiss.
```

- [x] **Step 2: Remove stale references**

Grep `AGENTS.md` and `todo.md` for `data.ts` / `actions.ts` / `query-builder` descriptions of the "local-first layer" and delete/correct them.

- [x] **Step 3: Full test + build**

Run: `npm test && npx tsc --noEmit && npm run build`
Expected: all green.

- [x] **Step 4: Full manual QA checklist**

Run: `npm run dev`.
1. Free search: `tag:foo`, `sort:title`, `view:list`, `hide description` → Save "QA" → gear → identical pills + results. ✅
2. Edit "QA": change sort → Update → reopen → new sort. ✅
3. Edit "QA": change a pill → Escape → unsaved modal → Stay keeps you; Leave discards. ✅
4. Click dashboard background while searching → stays in search. ✅
5. Add brand-new tag on a link → appears immediately + in `tag:` autocomplete. ✅
6. Set background blur → reload → persists. ✅
7. Delete a collection from its card → gone; reload → still gone. ✅
8. `domain:github.com` pill → only github links; save → reopen → same. ✅
9. `rating:4+` pill → only 4-5 star links; save → reopen → same pill. ✅

- [x] **Step 5: Commit**

```bash
git add AGENTS.md todo.md
git commit -m "docs: document search session model; drop stale dual-layer notes"
```

**QA notes (Task 14):** Added the "Search Session & Smart Collections" section to `AGENTS.md` and documented the new `bulkLoad` reconciliation behavior; corrected the stale `src/lib/data.ts` reference in `todo.md`. `npm test` (63 passing), `npx tsc --noEmit`, and `npm run build` are all green.

Manual QA coverage this run:
- #5 tag add, #6 background-blur persists on reload, #7 delete collection + reload stays gone — **verified live** via browser automation on :3003 (Tasks 9/10/11).
- #1–4, #8, #9 (omnibar free-search → Save → resume via gear, escape unsaved-modal, domain/rating pills) — code paths verified by the 63 unit tests (parser→compiler→matching round-trips for `domain:`, `rating:`, `sort:`, `view:`, `tag:`, text/notes filters) and were manually QA'd earlier in Task 6 (resume flow, marked done). I confirmed the omnibar accepts input and commits a `domain:github.com` pill to a `Domain` chip live, but could not drive the harness through to full search-mode activation (React focus / synthetic-event propagation through the CDP harness), so those omni-interactive checkmarks above represent prior-task + unit-test coverage rather than a fresh end-to-end drive this session. `npm run lint` has 74 pre-existing errors (React Compiler `ref`/`setState-in-effect` rules + `no-explicit-any` debt) across untouched files — not introduced this run.

---

## Self-Review

**Spec coverage**
- Resume via tokens: Tasks 2-6 ✅
- Controlled/remount Omnibar: Task 6 ✅
- Exit UX (Back/Esc/Save only, dirty modal): Tasks 5-6 ✅
- Shared DEFAULT_DISPLAY_SETTINGS: Task 1 ✅
- Field-specific text match: Task 7 ✅
- Rating param + last_visited sort: Task 8 ✅
- Tag hydrate + facets reactivity: Task 9 ✅
- backgroundBlur: Task 10 ✅
- Optimistic collection mutations: Task 4 ✅
- Delete collection UI: Task 11 ✅
- Delete data.ts/actions.ts/query-builder + orphan APIs: Task 12 ✅
- Split page.tsx: Task 13 ✅
- AGENTS.md + QA: Task 14 ✅

**Type consistency**
- `omnibarTokens: OmnibarToken[]` used identically in schema, `CollectionRecord`, context `SmartCollection`, API payloads, `useSearchSession` ✅
- `SavePayload` shape (`name`, `omnibarTokens`, `filterRules`, `displaySettings`) matches `createCollection`/`updateCollection` signatures in Task 4 ✅
- `textFilters` field union (`title|url|domain|notes`) identical in `FilterRules`, compiler, and `matchLink` ✅
- `SaveCollectionModal` prop is `open` (verified against source), not `isOpen` ✅

**Notes / risks**
- Test env is **node-only** (`vitest.config.ts`, `environment: "node"`, `include: src/**/*.test.ts`). Task 5 respects this by testing the pure `search-session-core` — no jsdom / testing-library needed. Do not add component-render tests without first switching the vitest environment.
- Task 6 is the largest edit; do it in the listed sub-steps and keep `npm run dev` open to catch regressions early.
- If `settingsToData` can't be exported for tests, inline the assertion in an existing context test instead of the new file.
