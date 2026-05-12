<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Local-First Data Layer (Critical for This Project)

**Starboard is a local-first native-feeling app.** All reads and writes go through a direct synchronous data layer, **not** through API routes or React Query.

### Key Files
- `src/lib/data.ts` — Synchronous wrappers: `getCollections()`, `searchLinks(filters, limit, offset)`, `getCollectionLinks(id, limit, offset)`, `createCollection(...)`, `updateCollection(...)`, `saveLayout(...)`, `saveSettings(...)`. All mutations return the new entity or throw.
- `src/lib/starboard-context.tsx` — `StarboardProvider` + `useStarboard()` hook. Preloads collections/settings/facets on mount. Exposes optimistic mutations with automatic rollback on error. Provides a single global skeleton on cold boot (<100ms).

### Usage Pattern
```tsx
import { useStarboard } from "@/lib/starboard-context";

function MyComponent() {
  const { collections, settings, searchLinks, createCollection } = useStarboard();

  // Reactive search (sub-50ms, above-the-fold only)
  const results = useMemo(() => searchLinks(filters, 50, 0), [filters]);

  // Optimistic create
  const handleCreate = async (payload) => {
    try {
      await createCollection(payload); // updates local state immediately
    } catch (e) {
      // rollback happens automatically inside the hook
    }
  };
}
```

### Performance Contract
- Cold boot: one global skeleton while preloading core data
- Core data (collections, settings, facets): always in-memory after first render — **zero loading spinners**
- Search/filter: `searchLinks(filters, 50)` — sub-50ms even on 10k+ items
- Infinite scroll: pre-fetches next page when sentinel ~300px from bottom; silent append (no spinner)
- Mutations: optimistic + rollback on error (local state never diverges from SQLite)

### What NOT to Do
- Do **not** import `@tanstack/react-query` or create new `useQuery` hooks
- Do **not** call `/api/collections`, `/api/collections/preview`, or other API routes from the frontend
- Do **not** add `isLoading` states for core data — they should never appear
- Do **not** use `fetch()` for internal data access

### Future Migration Path
When TanStack DB stabilizes, the `data.ts` functions become the reactive query boundary. Component code stays unchanged.
