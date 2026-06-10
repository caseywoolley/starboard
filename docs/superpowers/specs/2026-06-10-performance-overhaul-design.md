# Performance Overhaul — Design

**Date:** 2026-06-10
**Status:** Approved
**Goal:** Make Starboard feel like a native app: near-instant load, instant dashboard ↔ search switching, instant search/sort/filter, smooth scrolling — with zero functional regressions.

## Context

Starboard is a local-first home-page app. With the current dataset (~6,434 links, ~27,584 link_facets, ~3,690 domain_favicons), profiling and code review identified these root causes of sluggishness:

1. **Boot:** `/api/preload` returns ~12–15 MB of JSON, ~9.5 MB of which is base64 favicon data. It is parsed on the main thread, duplicated into IndexedDB, and re-parsed on every warm boot. Additionally, the cached boot path awaits decoding of up to ~2,434 ImageBitmaps before `setLinksReady(true)`.
2. **View switching:** `CollectionGrid` is conditionally rendered (`{!searchMode && <CollectionGrid />}`), so returning to the dashboard remounts 15 collection cards, each re-running `dbSearchLinks(filterRules, -1, 0)` — ~15 full filter/sort/enrich passes over all links.
3. **Scrolling:** every visible search-result row carries its own `backdrop-filter: blur()` (one of the most expensive paint operations), its own TanStack DB subscription via `FaviconImage`, a canvas, and potentially its own favicon network fetch.
4. **Invalidation:** a single global `linkFacetVersion` counter is a dependency of collection previews, search results, suggestions, and the edit panel — one star click triggers ~17 full-dataset scans.

The chosen approach is **targeted surgical fixes**: keep the architecture (TanStack DB in-memory collections, synchronous reads, single-page client state, virtualizers) and fix each hot path in place. No workers, no new data layer, no new dependencies.

## Section 1: Boot / Initial Load

**Target:** usable content well under a second; preload payload drops from ~12–15 MB to ~1–2 MB.

1. **Strip favicons from `/api/preload`** (`src/app/api/preload/route.ts`). The route stops returning `domainFavicons` rows with base64 data. It instead returns a lightweight list of domains that have favicons, so the UI knows whether to attempt rendering one.
2. **Favicons become plain cacheable images.** `LinkItem` renders `<img src="/api/favicon/[domain]" loading="lazy">`. The favicon route returns `Cache-Control: public, max-age=31536000, immutable` so warm visits hit browser cache with zero JS work. Delete the base64 → ImageBitmap → canvas pipeline: `src/lib/favicon-image-cache.ts`, the canvas/subscription logic in `src/components/favicon.tsx`, and the unused `GridFavicon`.
3. **Don't block boot on favicon decode.** Remove `await preloadFaviconImages(...)` before `setLinksReady(true)` in `src/lib/starboard-context.tsx` (the whole call becomes unnecessary once favicons are `<img>` tags).
4. **Skip redundant re-hydration.** The preload response gains a cheap checksum (max `updatedAt` + per-table row counts). Warm boot: hydrate from IndexedDB instantly, fetch fresh data in the background, and only re-`bulkLoad` + rewrite IndexedDB if the checksum differs. Unchanged data means zero second render pass.
5. **Tame `warmFaviconCache`.** Chunk the batch-warm POST (~50 domains per call), schedule via `requestIdleCallback`, start only after first paint. Server-side work is unchanged, just spread out.

Cold boot becomes: HTML → localStorage-instant shell → small JSON parse → links render → favicons stream in as cached images. Favicons may pop in a beat after text on a truly cold first visit; this trade-off is accepted.

## Section 2: Dashboard ↔ Search Switching

**Target:** switching is a pure CSS visibility toggle — zero remount, zero recompute, instant in both directions.

1. **Keep `CollectionGrid` mounted.** Replace `{!searchMode && <CollectionGrid />}` (src/app/page.tsx) with an always-mounted container hidden via `display: none` (or `visibility: hidden` + `content-visibility: auto`), matching how the search results container already works. Cards, virtualizers, and grid layout survive the round trip.
2. **Cap collection preview queries.** `CollectionGrid` currently runs `dbSearchLinks(filterRules, -1, 0)` per collection. Change to a small limit (~30 — enough for visible rows plus headroom in a short virtualized card). If a card displays a total count, derive it from a cheap count query (filter only, no sort/enrich).
3. **Per-link invalidation.** Replace the single global `linkFacetVersion` dependency with per-link versioning: rating a link bumps a version keyed by link id. Each memo (collection previews, search results, edit panel) tracks the set of link ids it rendered and recomputes only if a changed id intersects that set. A star click then re-renders only the affected row(s).
4. **Decouple suggestions.** The tag/domain suggestion source stops enriching all links (`searchLinks({}, -1, 0)`); it derives domain/tag frequency directly from the raw collections, cached, invalidated only on link add/remove or tag mutations — not on rating changes.

## Section 3: Scrolling & Rendering

**Target:** smooth 60fps scroll on all list surfaces; same visual look.

1. **Blur once per container, not per row.** Search result rows (list and grid modes in `src/app/page.tsx`) currently each carry `backdrop-filter: blur()`. Restructure: one backdrop-blur layer on the scroll container (or a single full-bleed layer behind the virtualized list); rows become semi-transparent fills on top. Same glass look, one blur surface. Collection cards already blur at the card level — no change.
2. **Plain `<img>` favicons** (from Section 1) remove per-row subscriptions, canvases, effects, and fetch waterfalls.
3. **Remove `measureElement` from `CollectionCard` rows** (`src/components/collection-card.tsx`). Heights are uniform (`getLinkItemHeight`); use fixed `estimateSize` like `DashboardResultsList` already does.
4. **Lazy enrichment.** `searchLinks` returns raw filtered/sorted links; `enrichLink` runs only for rows the virtualizer renders (in the row component, memoized per link id + per-link version). Typing no longer allocates thousands of enriched objects per debounce tick. The `searchLinks` public signature stays compatible for callers that still need enrichment (`enrichLink` remains exported).
5. **Precompute sort keys.** Rating sort currently calls `enrichLink` inside the comparator; build a rating lookup map once before sorting. Parse `createdAt`/`updatedAt` into numeric timestamps once at hydration and compare numbers in sorts/filters instead of `new Date(...)` per comparison.
6. **Hoist `StarRating` statics** (`src/components/star-rating.tsx`). One shared SVG `<defs>` (gradients) and one global keyframes style instead of per-instance duplicates.
7. **CSS `:hover` instead of JS mouse handlers.** Header buttons (page.tsx) and card items (link-item.tsx) replace `onMouseEnter`/`onMouseLeave` inline-style writes with CSS classes so hover stays compositor-only.

## Section 4: Out of Scope

- Web Workers / off-main-thread search (unnecessary at this data size once hot paths are fixed; conflicts with the synchronous-read contract in AGENTS.md).
- Binary boot payload formats.
- Changes to the SQLite schema or persistence API routes beyond the preload/favicon routes described above.
- Rollback-on-error for optimistic mutations (existing known gap, unchanged).

## Section 5: Testing & Verification

**Automated (Vitest, already set up):**
- `searchLinks` limit behavior and raw (non-enriched) return path.
- Sort-key precomputation correctness (rating map, numeric timestamps) vs. previous behavior.
- Checksum skip-rehydrate logic (same checksum → no bulkLoad; different → full rehydrate).
- Per-link invalidation: changed-id/rendered-set intersection logic.

**Manual perf checklist:**
- Cold boot: preload network payload < 2 MB; links visible without waiting on favicon work.
- Dashboard ↔ search toggle: React DevTools profiler shows no `CollectionCard` re-renders on toggle.
- Scroll: DevTools performance trace shows no long tasks and no per-row paint storms during fast scroll of search results.
- Star click: only the affected row(s) re-render.

**No functional regressions:** search, filters, sort, ratings, tags, edit panel, context menu, dnd reordering, and import all work identically. Visual appearance is preserved (glass look maintained via container-level blur).
