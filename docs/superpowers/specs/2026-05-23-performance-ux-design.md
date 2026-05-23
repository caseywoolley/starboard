# Performance & UX Improvements

## Goals

Eliminate the black flash on load, make page refreshes instant, fix scroll jank in search grid view, eliminate the freeze after collection drag/resize, and add directional resize handles with no visual indicator.

## 1. Architecture: Instant Load

### Problem
- Page renders `--sb-bg-deep` (#0b0e14 — nearly black) until React hydrates and data loads
- `preloadFaviconImages()` blocks `setIsReady(true)` — decodes ALL favicon ImageBitmaps sequentially before the UI can render
- Every page refresh re-fetches `/api/preload` from SQLite (HTTP round-trip + disk I/O + JSON serialization)

### Solution
1. **Persist background URL to localStorage** when settings are saved. `layout.tsx` reads it from localStorage inline so the background image renders before React hydrates. Falls back to the default Unsplash URL if no saved setting exists.

2. **Cache preload response in IndexedDB** (new `src/lib/preload-cache.ts` module):
   - On mount, check IndexedDB cache first (async, but fires immediately)
   - Hydrate TanStack DB collections from cache (synchronous, sub-ms)
   - Call `setIsReady(true)` immediately — UI renders with cached data within the same microtask
   - Fetch `/api/preload` in background, update cache when fresh data arrives
   - On first visit (no cache), fetch API normally — but favicons don't block anymore

3. **Defer favicon ImageBitmap decoding**:
   - Move `preloadFaviconImages()` to after `setIsReady(true)`
   - Visible favicons decode naturally via the existing `FaviconImage` lazy mechanism (skeleton → decode → canvas)
   - Background warm-fetch continues as before

4. **Cache favicon data in IndexedDB** alongside preload JSON so ImageBitmaps don't need re-decoding on refresh (store base64 data, decode on restore)

### Data Flow (after refresh with cache)
```
layout.tsx renders <body style={{backgroundImage: localStorage.bgUrl}}>
  → Background visible immediately (no black flash)
StarboardProvider mounts
  → Read IndexedDB cache → hydrate TanStack DB → setIsReady(true)
  → UI renders with collections/links (no spinner)
  → Background fetch /api/preload → update cache → decode new favicons
```

### Files Changed
- `src/lib/starboard-context.tsx` — reorder preload flow, add cache check + restore
- `src/app/layout.tsx` — inline background image from localStorage
- `src/lib/preload-cache.ts` — new module: IndexedDB read/write for preload data

## 2. Search Grid Scroll Performance

### Problem
- `measureElement` on every virtual row causes height readjustment after render (rows estimate at fixed height, get measured at same height, trigger unnecessary re-layout)
- `overscan: 2` is too low — fast scrolling shows blank rows
- Favicon pre-decode blocking (fixed in Section 1)

### Solution
1. Remove `ref={searchVirtualizer.measureElement}` from all rows (both list and grid). Row heights are uniform per view mode (list=48px, cards=calculated), so `measureElement` only causes unnecessary re-layout on every render.
2. Increase `overscan` from 2 to 10 for smoother fast scrolling.
3. These changes apply to both `DashboardResultsList` (page.tsx) and `SearchPageResultsList` (search/page.tsx).

### Files Changed
- `src/app/page.tsx` — `DashboardResultsList` component
- `src/app/search/page.tsx` — `SearchPageResultsList` component

## 3. Collection Drag/Resize Freeze

### Problem
`CollectionGrid` computes the `cards` array (calling `dbSearchLinks` for every collection) in the render body — no memoization. Every state change triggers full recomputation of all collection preview links, blocking the main thread.

### Solution
Wrap the cards computation in `useMemo` keyed on `collections`. Only recompute when the collections array identity changes (which only happens after a mutation, not during drag).

### Files Changed
- `src/app/page.tsx` — `CollectionGrid` component

## 4. Resize Handles & Indicator

### Problem
- Only southeast (`se`) resize handle — user wants all sides and corners
- `::after` pseudo-element draws a small arrow indicator — user wants no visual indicator, only cursor changes

### Solution
1. Change `resizeConfig.handles` from `["se"]` to `["n", "s", "e", "w", "ne", "nw", "se", "sw"]`
2. Remove the `::after` arrow CSS for resize handles in `globals.css`
3. `react-resizable` handles cursor changes automatically per handle direction

### Files Changed
- `src/app/page.tsx` — `resizeConfig.handles` array
- `src/app/globals.css` — remove `.react-resizable-handle::after` styles
