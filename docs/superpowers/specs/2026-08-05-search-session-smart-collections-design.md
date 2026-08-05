# Search Session & Smart Collections Design

**Date:** 2026-08-05  
**Status:** Approved for implementation planning  
**Primary goal:** Fix smart-collection resume (gear → full editable search session)  
**Scope:** Resume architecture + full P0/P1 cleanup (no legacy preservation)

---

## Problem

Smart collections correctly persist `filterRules` + `displaySettings` for dashboard previews, but the **search session is omnibar-token-centric** with no reverse path and no controlled reset.

Concrete failures today:

1. Opening a collection via gear never hydrates omnibar pills (`filtersToTokens` does not exist; Omnibar never receives `initialTokens`).
2. Omnibar owns private `tokens[]` and continuously `onChange(compileTokens(...))`, overwriting page-loaded filters with empty/stale compile.
3. Edit load **merges** filters (`{...prev, ...fr}`) instead of replacing — stale keys leak across sessions.
4. Click-outside / chrome clicks exit search easily; dirty detection via `JSON.stringify` on merged state is unreliable.
5. Multiple `DEFAULT_DISPLAY_SETTINGS` sources (page, compiler, API, context) cause display jumps.
6. Parallel dead stacks (`data.ts` / `actions.ts` / `query-builder` / orphan read APIs) diverge from the live TanStack DB path (e.g. rating scale 0–5 vs 0–100).
7. P0 product bugs: new tags don’t hydrate into `facetsCollection`; `backgroundBlur` stripped from settings types; collection/tag mutations not optimistic.

**No legacy requirement:** User will reimport bookmarks if needed. Do not build decompile fallbacks or migration backfills for old collection rows.

---

## Goals

1. Gear on a smart collection opens search mode with **exact** omnibar pills, filters, sort, view, and show-* display from last save.
2. Any change in search that affects results or presentation is saved on the collection and comes back identically.
3. Exit only via Back / explicit Exit / Escape — no accidental click-outside dismiss; unsaved modal when dirty.
4. Single search-session model shared by free search and collection edit.
5. P0 bugs fixed; P1 dead dual-layer removed; `page.tsx` split around the session.

## Non-goals

- Client FTS / ranking upgrades
- Shareable search URLs
- Curated collections, following, value-interfaces UI
- Preview query caching (optional follow-up)
- Preserving or upgrading pre-change smart collections without tokens

---

## Architecture

### Mental model

One **search session** owns the live omnibar. A **smart collection** is a named snapshot of that session.

```
Omnibar tokens  ──compile──►  filterRules + displaySettings  ──searchLinksRaw──► results
       ▲                              │
       │                         saved on collection
       └── load on gear-edit ─────────┘  (omnibarTokens + compiled fields)
```

| Layer | Responsibility |
|-------|----------------|
| Search session (`useSearchSession`) | mode, editingId, name, tokens, compiled filters/display, dirty, exit/save |
| Omnibar | **Controlled:** `tokens` + `onTokensChange`; not an independent SoT |
| Collection record | name, omnibarTokens, filterRules, displaySettings, layoutPosition |
| Dashboard cards | Preview via `searchLinksRaw(filterRules)` only |
| Persistence | Save writes tokens **and** compiled rules/display in one payload |

### View switching (unchanged shell)

Still a single SPA page (`src/app/page.tsx` shell) with `searchMode` CSS visibility (grid stays mounted). No new routes required.

---

## Data model

### Schema (`smart_collections`)

Add:

```ts
omnibarTokens: text("omnibar_tokens", { mode: "json" }).$type<OmnibarToken[]>().notNull()
// For greenfield/reimport: required. Existing rows: migration may set default []
// or user deletes/reimports — no decompile backfill.
```

Keep:

- `filterRules` (JSON, required) — query/preview engine
- `displaySettings` (JSON, required) — card + search presentation
- `layoutPosition`, `name`, `description`, timestamps

Drop from client concern (schema may remain unused): `includeFollowing`, `isPinned` until a UI needs them.

### Client types (single definition)

- One `CollectionRecord` / client `SmartCollection` (prefer `starboard-db` or `types/index.ts` — not three copies).
- `omnibarTokens: OmnibarToken[]` on the client record.
- One exported `DEFAULT_DISPLAY_SETTINGS` used by:
  - search session initial state
  - `compileTokens` baseline
  - API `POST /api/collections` default
  - context `createCollection` insert fallback
- `SettingsRecord` / `SettingsData` include `backgroundBlur: number`.

### Save payload

```ts
{
  name: string;
  omnibarTokens: OmnibarToken[];
  filterRules: FilterRules;      // compileTokens(tokens).filters
  displaySettings: DisplaySettings; // compileTokens(tokens).display
}
```

API create/update must accept and persist `omnibarTokens`. Preload must return it.

---

## Search session API

Extract `useSearchSession` from page god-component logic.

```ts
type SearchSession = {
  searchMode: boolean;
  editingId: string | null;
  collectionName: string;
  tokens: OmnibarToken[];
  filters: FilterRules;
  display: DisplaySettings;
  isDirty: boolean;

  enterSearch: () => void;
  editCollection: (id: string) => void;
  setTokens: (tokens: OmnibarToken[]) => void;
  setCollectionName: (name: string) => void;
  requestExit: () => void;      // dirty → pendingExit modal; else reset
  confirmExit: () => void;
  cancelExit: () => void;
  save: (name: string) => Promise<void>;
  reset: () => void;

  // modal flags
  exitModalOpen: boolean;
  saveModalOpen: boolean;
  openSaveModal: () => void;
  closeSaveModal: () => void;
};
```

### Behaviors

| Action | Behavior |
|--------|----------|
| `enterSearch` | `searchMode=true`, empty tokens, `DEFAULT_DISPLAY_SETTINGS`, `editingId=null` |
| `editCollection(id)` | Load collection; set tokens from `omnibarTokens` (if missing/empty, start empty — no legacy decompile); snapshot tokens+name for dirty; compile; `searchMode=true` |
| Token changes | `setTokens` → `useMemo(compileTokens)` → filters/display for results |
| `isDirty` | `tokens` or `collectionName` ≠ snapshot taken at enter/edit (stable serialize) |
| `requestExit` | If dirty → exit modal; else `reset` |
| Exit triggers | Back button, explicit Exit control, Escape only. **Remove** click-outside / header content-click dismiss |
| `save(name)` | Compile → `createCollection` or `updateCollection` with full payload → optimistic TanStack update → `reset` |
| Empty tokens | **Allow** save (valid “all links” board) |

### Controlled Omnibar

```ts
type OmnibarProps = {
  tokens: OmnibarToken[];
  onTokensChange: (tokens: OmnibarToken[]) => void;
  onSearchModeChange?: (active: boolean) => void;
  // Keep internal draft input for typing; committing a token calls onTokensChange.
  // Do not run useEffect that pushes compile upward as SoT — parent compiles.
};
```

On `editCollection` / `reset` / `enterSearch`, parent replaces `tokens` entirely (controlled). Use `key={editingId ?? "new-search"}` only if needed to reset internal draft input — prefer explicit reset props over remount if possible.

### Dirty & unsaved

- Free search with tokens is dirty (abandon warns).
- Editing collection: dirty if tokens or name changed vs open snapshot.
- Save modal: create always asks name; update prefills name and allows rename.

### Delete collection

Wire existing `deleteCollection` in context + `DELETE /api/collections/[id]` to card UI (context menu or edit chrome). Confirm dialog. Not blocked on search session.

---

## Omnibar / filter completeness

So saved sessions mean what the pills say:

1. **Rating filter** — add `OMNIBAR_PARAMS` entry (compiler already has `rating-filter`).
2. **Field-specific text** (`domain`, `title`, `url`, `notes`) — implement real matching in `matchLink` / `searchLinksRaw` (today collapsed to global `textQuery` on title+description only).
3. **Sort** — expose `last_visited` in omnibar params if type already allows it.
4. **Compiler defaults** — start from shared `DEFAULT_DISPLAY_SETTINGS`; display-element tokens toggle from that baseline.
5. **Negated flags** on date/numeric/rating tokens — either implement in compile+match or remove from token types in a follow-up; **this effort:** implement tag/source exclusions (already partially there) and document date/numeric negate as follow-up if not already compiled.

Dashboard previews and search must use the **same** `searchLinksRaw` semantics (single engine).

---

## P0 bugfixes

### 1. Tag hydrate

`addTag` must:

1. Optimistically insert facet def into `facetsCollection` when creating a new tag name.
2. Insert `linkFacet` row.
3. Invalidate/enrich indexes as today.
4. Persist via API; API should return `{ attachment, facetDef? }` so client can reconcile IDs.

### 2. Facets reactivity

`allTags` / autocomplete must depend on reactive `facets` from `useStarboard()`, not `facetsCollection` module identity in `useMemo`.

### 3. `backgroundBlur`

Add to `SettingsRecord`, `SettingsData`, `settingsToData`, page settings wiring. Remove `as any` casts.

### 4. Optimistic mutations

Align with AGENTS.md:

| Mutation | Target behavior |
|----------|-----------------|
| create/update/delete collection | Optimistic TanStack update, then API |
| addTag / removeTag | Optimistic (incl. facet def), then API |
| updateLink / updateRating | Already optimistic — keep |
| saveSettings / saveLayout | Prefer optimistic local then API |

No full rollback framework required in this effort; log failures (existing pattern). Optional: toast on failure later.

---

## P1 cleanup

### Delete dead dual data layer

- Delete `src/lib/data.ts`
- Delete `src/lib/actions.ts`
- Remove imports/references; update any docs (`todo.md`) that still describe them as the live path

### Remove dual filter engine & orphan read APIs

After confirming no server consumers needed:

- Delete `src/lib/query-builder.ts` **or** keep only if a write path still needs it (prefer delete)
- Delete or stub-remove unused routes:
  - `GET /api/search`
  - `GET /api/collections`, `GET /api/collections/[id]` (preload owns list)
  - `GET/POST /api/collections/preview`
  - `GET /api/collections/[id]/links`
  - `PATCH /api/collections/display` if unused
  - Other GET-only facets/settings/links list routes unused by FE

Keep write routes used by context (`POST/PATCH/DELETE` collections, links, tags, rating, settings, layout, preload, favicon, import).

### Unify types & defaults

- Single client collection type with `omnibarTokens`
- Single `DEFAULT_DISPLAY_SETTINGS`
- Tighten `any` on collection/link props where touched

### Split `page.tsx`

| Extract | Destination (suggested) |
|---------|-------------------------|
| Search session state machine | `src/hooks/use-search-session.ts` (or `src/lib/search-session.ts`) |
| `DashboardResultsList` | `src/components/dashboard-results-list.tsx` |
| `CollectionGrid` + layout helpers | `src/components/collection-grid.tsx` |
| Dead code removal | `sortOptions`, `sourceOptions`, unused toggles, `handleSave`, `editLoading`/`searchLoading` constants, unused `availableTags` if superseded |

Shell retains: provider consumers, settings chrome, omnibar mount, modals wiring.

### AGENTS.md

Document:

- Search session owns tokens; collections store tokens + compiled rules
- UI reads via TanStack DB / `searchLinksRaw` (unenriched virtualized lists may call `searchLinksRaw` directly)
- No frontend fetch for reads

---

## API changes

### `POST /api/collections` / `PATCH /api/collections/[id]`

Accept `omnibarTokens: OmnibarToken[]`. Persist JSON. Validate array (zod or manual).

### `GET /api/preload`

Include `omnibarTokens` on each collection (parse JSON).

### Context

```ts
createCollection({ name, omnibarTokens, filterRules, displaySettings, ... })
updateCollection(id, { name?, omnibarTokens?, filterRules?, displaySettings?, ... })
```

Hydrate `collectionsCollection` with tokens field.

---

## UX summary

| Entry | Result |
|-------|--------|
| Focus/type in omnibar | Free search session |
| Gear on card | Edit that collection’s session |
| Back / Exit / Escape | `requestExit` |
| Click empty chrome | **No exit** |
| Save | Modal → persist tokens+rules+display → exit clean |
| Delete | Confirm → `deleteCollection` |

---

## Testing

### Unit (extend existing omnibar / starboard-db tests)

1. `compileTokens` round-trip stability for representative token sets (save payload shape).
2. `matchLink` field-specific text: domain, title, url, notes.
3. Rating filter on client star scale (0–5) consistent with storage (`numericValue / RATING_SCALE`).
4. `DEFAULT_DISPLAY_SETTINGS` single import used by compiler baseline test.

### Unit / integration-style (context)

5. `addTag` with new name inserts facet def + linkFacet into collections.
6. `settingsToData` / save includes `backgroundBlur`.
7. `createCollection` / `updateCollection` optimistic insert includes `omnibarTokens`.

### Manual QA checklist

1. Free search: add tags, sort, view list, hide description → Save as “Test” → gear → identical pills and results.
2. Edit: change sort → Save → reopen → new sort.
3. Edit: change pills → Escape → unsaved modal → stay / discard.
4. Click dashboard background while searching → stays in search.
5. Add brand-new tag on a link → appears on row and in omnibar tag suggestions without reload.
6. Set background blur → reload → blur persists.
7. Delete collection from UI → gone from grid and DB after reload.

---

## Implementation order (for plan skill)

1. Schema + types + preload/API accept `omnibarTokens`; shared `DEFAULT_DISPLAY_SETTINGS`
2. Controlled Omnibar + `useSearchSession` + page wire-up (exit UX, save/load tokens)
3. Omnibar completeness (rating param, field match, sort field, compiler defaults)
4. P0: tags, facets reactivity, blur, optimistic collection/tag mutations
5. P1: delete data/actions/query-builder/orphan routes; split page components; strip dead code
6. Tests + AGENTS.md + manual QA

---

## Success criteria

1. Gear → omnibar pills + results + display match last save exactly.
2. Change filter/sort/view/show-* → Save → reopen → identical.
3. No accidental click-outside exit; dirty exit confirms.
4. New tags visible immediately; background blur round-trips.
5. `data.ts`, `actions.ts`, and dual query-builder read path gone (or no remaining importers).
6. Search session logic lives outside a 1k-line page monolith.

---

## Open decisions (resolved)

| Decision | Choice |
|----------|--------|
| Primary goal | Fix smart collection resume |
| Edit entry | Gear → search mode with pills |
| Exit UX | Back / Exit / Escape only |
| Exact resume SoT | Dual-write tokens + compiled rules (Approach B) |
| Legacy rows | No preservation; reimport OK |
| Empty collection save | Allowed |
| Cleanup scope | Resume + full P0/P1 |
