<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Local-First Data Layer (Critical for This Project)

**Starboard is a local-first native-feeling app.** All reads happen synchronously from in-memory TanStack DB collections. Writes are optimistic (instant UI update) then persisted to SQLite via API calls.

### Key Files
- `src/lib/starboard-db.ts` — TanStack DB collections (`linksCollection`, `collectionsCollection`, `facetsCollection`, `linkFacetsCollection`, `settingsCollection`) + synchronous query functions: `searchLinks(filters, limit, offset)`, `getCollectionLinks(id, limit, offset)`, `enrichLink(link)`. All data is in-memory after initial preload.
- `src/lib/starboard-context.tsx` — `StarboardProvider` + `useStarboard()` hook. Preloads ALL data via a single `/api/preload` call on mount. Hydrates TanStack DB collections. Exposes synchronous reads and optimistic mutations.
- `src/app/api/preload/route.ts` — Single route that returns all collections, links, facets, link-facets, and settings in one response.

### Data Flow
- **Preload**: Component mounts → single `GET /api/preload` → hydrate 5 TanStack DB collections → ready
- **Read**: `useMemo(() => searchLinks(filters, 50, 0), [filters])` → synchronous, from memory, sub-ms
- **Write**: Component calls mutation → TanStack DB updates optimistically → API call persists to SQLite
- **Reactivity**: `useSyncExternalStore` subscribes to TanStack DB collection changes → React re-renders on data change

### Usage Pattern
```tsx
import { useStarboard } from "@/lib/starboard-context";

function MyComponent() {
  const { collections, settings, searchLinks, createCollection } = useStarboard();

  // Reactive search (synchronous, sub-ms — from in-memory TanStack DB)
  const results = useMemo(() => searchLinks(filters, 50, 0), [filters]);

  // Optimistic create
  const handleCreate = async (payload) => {
    await createCollection(payload); // updates TanStack DB + persists to SQLite
  };
}
```

### Performance Contract
- Cold boot: one `GET /api/preload` call (single round-trip), then everything is in-memory
- All reads: synchronous from TanStack DB collections — **zero network calls, zero loading spinners**
- Search/filter: `searchLinks(filters, 50)` — sub-ms for 10k+ items (pure JS array operations)
- Mutations: optimistic (immediate TanStack DB update) + persist to SQLite (no rollback on error — yet)
- The old API routes (`/api/collections`, `/api/links`, etc.) exist for persistence but **frontend reads never call them**

### What NOT to Do
- Do **not** import `@tanstack/react-query` or create new `useQuery` hooks
- Do **not** call `/api/collections`, `/api/links`, or other API routes from the frontend for **reads** (writes still use them)
- Do **not** use `fetch()` for reading data — read from TanStack DB collections instead
- Do **not** add `isLoading` states for core data — they should never appear
- Do **not** `await searchLinks(...)` — it's synchronous, use `useMemo` instead

### TanStack DB Collections
Each collection is keyed by `id` (string). Create new ones in `src/lib/starboard-db.ts` if needed.
```ts
linksCollection = createCollection<LinkRecord, string>({
  id: "starboard-links",
  getKey: (l) => l.id,
  sync: { sync: () => () => {} },   // no-op sync; data loaded via hydrate*()
})
```
Collections use a no-op sync config. Hydration uses `bulkLoad()` which writes directly to the collection's internal `pendingOptimisticUpserts` + `pendingOptimisticDirectUpserts`, then calls `recomputeOptimisticState(true)` once. This triggers proper event emission and subscribers are notified — O(N) instead of inserting items one-by-one via `insert()` (which is O(N²) due to `recomputeOptimisticState` running per insert). **Do NOT write to `syncedData`** in `bulkLoad` — it confuses `collectOptimisticChanges` (uses `getPreviousValue` which reads from `syncedData`) and produces zero change events.

`bulkLoad` also **reconciles**: fresh preload/cache payloads are treated as authoritative full snapshots, so any record present locally but absent from the incoming set is evicted (marked as a delete). This keeps deleted resources (e.g. a deleted collection) gone across reloads instead of being resurrected by a stale upsert. Because of this, only call `hydrate*()`/`bulkLoad()` with **full** snapshots — never partial subsets meant to be merged in.

All collections are hydrated from `/api/preload` on mount. Keep mutation handlers in `starboard-context.tsx`.

### Search Session & Smart Collections
- A smart collection stores `omnibarTokens` (exact pills), plus compiled `filterRules` + `displaySettings`.
- The live search session state lives in `useSearchSession` (`src/hooks/use-search-session.ts`). The Omnibar is seeded via `initialTokens` and remounted with a `key` when the session changes; committed pills flow up via `onTokensChange`.
- Dashboard card previews read `filterRules` through `searchLinksRaw` — they never need tokens.
- Reads stay synchronous from TanStack DB; `searchLinksRaw` is fine for unenriched virtualized lists.
- Exit search only via Back button, Escape, or Save — no click-outside dismiss.
