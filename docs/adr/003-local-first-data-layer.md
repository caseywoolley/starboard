# ADR 002: Local-First Data Layer (Direct SQLite Access)

## Status
Accepted

## Context
The application requires a "native app" feel: instant loads, zero loading spinners for core data, sub-50ms filter/search on thousands of items. Previous attempts with TanStack Query introduced state machine overhead and hydration/persistence race conditions. TanStack DB was considered but not yet integrated.

## Decision
Replace TanStack Query entirely with a direct, synchronous data access layer:
- `src/lib/data.ts` — Thin synchronous wrappers over `better-sqlite3` + Drizzle + `query-builder.ts`
- `src/lib/starboard-context.tsx` — React Context (`StarboardProvider`) that pre-loads core entities (collections, settings, facets) on mount and exposes `useStarboard()` hook
- All mutations are optimistic: update in-memory state immediately, persist to SQLite, rollback on error
- Search/filter results use `searchLinks(filters, limit, offset)` called directly in `useMemo` or render — no API roundtrips
- Global skeleton shown only on first cold boot (<100ms); after that, all data is in-memory or lazy-loaded above-the-fold

## Rationale
- **Zero abstraction overhead**: Direct function calls, no React Query cache, no `isLoading` state machine, no `fetch` serialization
- **Predictable performance**: SQLite on localhost is sub-millisecond for small result sets; limiting to `limit=50` (above-the-fold) guarantees <50ms even on 10k+ item datasets
- **Simple mental model**: Data lives in one place (SQLite file). React state is a cache that is always kept in sync via optimistic updates + rollback
- **Future-proof for TanStack DB**: The `data.ts` functions form a clean migration boundary. When TanStack DB stabilizes, these functions become the reactive query layer without changing component code

## Consequences
- No more TanStack Query dependencies (`@tanstack/react-query*`, `query-async-storage-persister`, `react-query-persist-client`)
- SSR hydration removed (no `dehydrate`, no server-side `prefetchQuery`)
- `query-provider.tsx` and `queries.ts` deleted
- Dead components (`glass-panel.tsx`, `link-card.tsx`, `link-detail.tsx`, `add-link-modal.tsx`, `facet-rating.tsx`, `sidebar.tsx`) removed
- `next-auth` and `motion` packages removed (unused)
- `CLAUDE.md` and `AGENTS.md` updated to reflect new architecture
- New global skeleton pattern: single centered loader on cold boot only
- Infinite scroll pre-fetches next page before user reaches end; no visible loading state for appends
- Tag/rating filters remain post-filter in JS (acceptable for <50k items; future optimization pushes to SQL JOINs)

## Migration Notes
- All existing API routes (`/api/collections`, `/api/collections/preview`, etc.) remain for potential external use or future server-side rendering needs, but are no longer called by the frontend
- `query-builder.ts` logic is unchanged and reused by `data.ts`
- Optimistic rollback ensures local state never diverges from SQLite on mutation failure

## Date
2026-05-08
