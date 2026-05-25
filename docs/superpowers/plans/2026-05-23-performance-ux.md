# Performance & UX Improvements — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate black flash on load, make page refreshes instant, fix scroll jank in search grid view, eliminate freeze after collection drag/resize, add all-direction resize handles with no visual indicator.

**Architecture:** Add IndexedDB preload cache for instant restore on refresh. Defer favicon ImageBitmap decoding so UI renders before favicons. Memoize collection card computation to prevent re-render freeze. Fix virtualizer config for smooth scrolling. Persist background URL to localStorage for immediate render.

**Tech Stack:** Next.js 16, React 19, TanStack DB, @tanstack/react-virtual, react-grid-layout, IndexedDB

---

### Task 1: Preload Cache Module

**Files:**
- Create: `src/lib/preload-cache.ts`

A module that stores the preload API response in IndexedDB. On restore, provides the cached data synchronously from an in-memory cache that's populated from IndexedDB on init. Stores a `cachedAt` timestamp for staleness checks.

- [ ] **Step 1: Create `src/lib/preload-cache.ts`**

```ts
// ─── IndexedDB-backed preload cache ──────────────────────────────────────
// Stores the full /api/preload response in IndexedDB so page refreshes
// can hydrate TanStack DB collections before the API round-trip completes.
// On first visit (no cache), the API fetch proceeds normally.

const DB_NAME = "starboard-preload";
const STORE_NAME = "preload";
const DB_VERSION = 1;

type PreloadCache = {
  key: "v1";
  data: any;
  cachedAt: number;
};

let cachedData: any | null = null;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadFromDB(): Promise<PreloadCache | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    return new Promise((resolve) => {
      const req = store.get("v1");
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveToDB(data: any): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({
      key: "v1",
      data,
      cachedAt: Date.now(),
    } satisfies PreloadCache);
    tx.oncomplete = () => {};
  } catch (e) {
    console.warn("[preload-cache] save failed", e);
  }
}

let initPromise: Promise<void> | null = null;

export async function initPreloadCache(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const entry = await loadFromDB();
    if (entry) {
      cachedData = entry.data;
    }
  })();
  return initPromise;
}

export function getCachedPreloadData(): any | null {
  return cachedData;
}

export function hasCachedPreloadData(): boolean {
  return cachedData !== null;
}

export function clearPreloadCache(): void {
  cachedData = null;
  saveToDB(null).catch(() => {});
}

export async function updatePreloadCache(data: any): Promise<void> {
  cachedData = data;
  await saveToDB(data);
}
```

- [ ] **Step 2: Commit**

```
git add src/lib/preload-cache.ts
git commit -m "feat: add IndexedDB preload cache module"
```

---

### Task 2: Persist Background URL to localStorage

**Files:**
- Modify: `src/app/layout.tsx`
- Modify: `src/lib/starboard-context.tsx`

Store the background image URL in localStorage when settings change, so `layout.tsx` can render it inline before React hydrates.

- [ ] **Step 1: Add background URL persistence to settings save**

In `src/lib/starboard-context.tsx`, update the `saveSettings` callback to write the background URL to localStorage:

```ts
// Inside saveSettings, add after the fetch call:
const saveSettings = useCallback(async (payload: any) => {
  const res = await fetch("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const updated = await res.json();
  const existing = [...settingsCollection.values()];
  if (existing.length > 0) {
    settingsCollection.update(existing[0].id, (draft) => {
      Object.assign(draft, payload);
    });
  }
  // Persist background URL to localStorage so layout.tsx can show it instantly
  if (payload.backgroundImage !== undefined) {
    localStorage.setItem("sb-bg-url", payload.backgroundImage ?? "");
  }
  return updated;
}, []);
```

Also persist on initial hydration when settings load from preload. In the preload effect, after `hydrateSettings`:

```ts
// After hydrateSettings:
if (data.settings?.backgroundImage) {
  localStorage.setItem("sb-bg-url", data.settings.backgroundImage);
}
```

- [ ] **Step 2: Set background image in `layout.tsx` inline**

In `src/app/layout.tsx`, add an inline script before the body renders that sets the background image style:

```tsx
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const defaultBg = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";

  return (
    <html lang="en" className={`h-full antialiased dark ${dmSans.variable} ${jetbrainsMono.variable} ${shrikhand.variable}`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){
              const url = localStorage.getItem("sb-bg-url") || "${defaultBg}";
              document.documentElement.style.setProperty("--sb-inline-bg", "url(" + url + ")");
            })()`,
          }}
        />
      </head>
      <body
        className="min-h-full flex"
        style={{
          backgroundImage: "var(--sb-inline-bg, none)",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundAttachment: "fixed",
        }}
      >
        <StarboardProvider>{children}</StarboardProvider>
      </body>
    </html>
  );
}
```

- [ ] **Step 3: Commit**

```
git add src/app/layout.tsx src/lib/starboard-context.tsx
git commit -m "perf: persist background URL to localStorage for instant render"
```

---

### Task 3: Reorder Preload Flow — Cache First, Defer Favicons

**Files:**
- Modify: `src/lib/starboard-context.tsx`

Replace the single `fetch("/api/preload")` → hydrate → decode favicons → `setIsReady` flow with: check cache → hydrate → `setIsReady` → background fetch → update cache → decode favicons.

- [ ] **Step 1: Update the preload `useEffect`**

In `src/lib/starboard-context.tsx`:

Add import at top:
```ts
import { initPreloadCache, getCachedPreloadData, hasCachedPreloadData, updatePreloadCache } from "@/lib/preload-cache";
```

Replace the existing `useEffect` (lines 176-218) with:

```ts
useEffect(() => {
  let cancelled = false;

  (async () => {
    // 1. Try cache first
    await initPreloadCache();
    if (cancelled) return;

    if (hasCachedPreloadData()) {
      const cached = getCachedPreloadData()!;
      hydrateLinks(cached.links ?? []);
      hydrateCollections(cached.collections ?? []);
      hydrateFacets(cached.facets ?? []);
      hydrateLinkFacets(cached.linkFacets ?? []);
      hydrateSettings(cached.settings ?? null);
      hydrateDomainFavicons(cached.domainFavicons ?? []);
      if (cached.settings?.backgroundImage) {
        localStorage.setItem("sb-bg-url", cached.settings.backgroundImage);
      }
      // Don't await favicon pre-decode — let FaviconImage handle lazily
      preloadFaviconImages(cached.domainFavicons ?? []).catch(() => {});
      if (!cancelled) setIsReady(true);
    } else {
      // No cache — need to show something (background is already visible from layout.tsx)
      // still call setIsReady so loading state resolves
      setIsReady(true);
    }

    // 2. Always fetch fresh data in background
    try {
      const res = await fetch("/api/preload");
      const data = await res.json();
      if (cancelled) return;

      // Hydrate fresh data (overrides any cached data)
      hydrateLinks(data.links ?? []);
      hydrateCollections(data.collections ?? []);
      hydrateFacets(data.facets ?? []);
      hydrateLinkFacets(data.linkFacets ?? []);
      hydrateSettings(data.settings ?? null);
      hydrateDomainFavicons(data.domainFavicons ?? []);
      if (data.settings?.backgroundImage) {
        localStorage.setItem("sb-bg-url", data.settings.backgroundImage);
      }

      // Update cache for next refresh
      updatePreloadCache(data).catch(() => {});

      // Pre-decode favicons in background (non-blocking)
      preloadFaviconImages(data.domainFavicons ?? []).catch(() => {});
    } catch (e) {
      console.error("[sb] preload error:", e);
    }

    if (!cancelled && !hasCachedPreloadData()) {
      setIsReady(true);
    }
  })();

  return () => { cancelled = true; };
}, []);
```

- [ ] **Step 2: Commit**

```
git add src/lib/starboard-context.tsx
git commit -m "perf: cache-first preload, defer favicon decoding"
```

---

### Task 4: Fix Search Grid Scroll Performance

**Files:**
- Modify: `src/app/page.tsx` — `DashboardResultsList`
- Modify: `src/app/search/page.tsx` — `SearchPageResultsList`

Remove `measureElement` refs from virtual rows (heights are uniform) and increase overscan.

- [ ] **Step 1: Fix `DashboardResultsList` in `page.tsx`**

Remove `ref={searchVirtualizer.measureElement}` from both list view and card view rows:

List view (line ~165): Remove `ref={searchVirtualizer.measureElement}`
```tsx
// Before:
<div key={link.id}
  data-index={rowIndex}
  ref={searchVirtualizer.measureElement}
  style={{ ... }}>
// After:
<div key={link.id}
  data-index={rowIndex}
  style={{ ... }}>
```

Card view (line ~200): Remove `ref={searchVirtualizer.measureElement}`
```tsx
// Before:
<div key={rowIndex} data-index={rowIndex} ref={searchVirtualizer.measureElement}
  style={{ ... }}>
// After:
<div key={rowIndex} data-index={rowIndex}
  style={{ ... }}>
```

Increase overscan from 2 to 10:
```ts
const searchVirtualizer = useVirtualizer({
  count: results.length === 0 ? 0 : Math.ceil(results.length / searchColumns),
  getScrollElement: searchGetScrollElement,
  estimateSize: searchEstimateSize,
  overscan: 10,
});
```

- [ ] **Step 2: Fix `SearchPageResultsList` in `search/page.tsx`**

Same changes — remove `ref={searchVirtualizer.measureElement}` from both list and card view rows, increase overscan to 10.

List view (line ~119): Remove `ref={searchVirtualizer.measureElement}`
Card view (line ~142): Remove `ref={searchVirtualizer.measureElement}`
Overscan (line ~90): Change `overscan: 2` to `overscan: 10`

- [ ] **Step 3: Commit**

```
git add src/app/page.tsx src/app/search/page.tsx
git commit -m "perf: remove measureElement from virtual rows, increase overscan to 10"
```

---

### Task 5: Fix Collection Drag/Resize Freeze

**Files:**
- Modify: `src/app/page.tsx` — `CollectionGrid`

Wrap the cards array computation in `useMemo` so it only recomputes when `collections` changes.

- [ ] **Step 1: Add useMemo to CollectionGrid**

Add `useMemo` import if not present (line 3 already has `useMemo` imported).

Replace the render-body for-loop with a `useMemo`:

```tsx
const cards = useMemo(() => {
  const result: Array<{
    key: string;
    collection: any;
    previewLinks: any[];
    totalCount: number;
  }> = [];
  for (const col of collections) {
    const filterRules = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : (col.filterRules || null);
    const displaySettings = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
    let previewLinks: any[] = [];
    let totalCount = 0;
    try {
      if (filterRules) {
        const linkResult = dbSearchLinks(filterRules, -1, 0);
        previewLinks = linkResult.links;
        totalCount = linkResult.total;
      }
    } catch (e) {}
    result.push({
      key: col.id,
      collection: { id: col.id, name: col.name, filterRules, displaySettings },
      previewLinks,
      totalCount,
    });
  }
  return result;
}, [collections]);
```

- [ ] **Step 2: Commit**

```
git add src/app/page.tsx
git commit -m "perf: memoize CollectionGrid cards computation to prevent drag freeze"
```

---

### Task 6: All-Direction Resize Handles & Remove Indicator

**Files:**
- Modify: `src/app/page.tsx` — `resizeConfig.handles`
- Modify: `src/app/globals.css` — remove `::after` arrow styles

- [ ] **Step 1: Add all resize handles in page.tsx**

In `CollectionGrid`, change `resizeConfig`:
```tsx
resizeConfig={{ handles: ["n", "s", "e", "w", "ne", "nw", "se", "sw"] }}
```

The `react-resizable` library handles cursor changes automatically per handle direction. No additional CSS needed for that.

- [ ] **Step 2: Remove resize indicator arrow CSS in globals.css**

Remove lines 246-252 from `src/app/globals.css`:
```css
.collection-grid .react-grid-item > .react-resizable-handle::after {
  border-color: rgba(255, 255, 255, 0.2);
}

.collection-grid .react-grid-item:hover > .react-resizable-handle::after {
  border-color: rgba(255, 255, 255, 0.4);
}
```

- [ ] **Step 3: Commit**

```
git add src/app/page.tsx src/app/globals.css
git commit -m "feat: add all-direction resize handles, remove arrow indicator"
```

---

### Self-Review Checklist

- [ ] **Spec coverage:** Task 1+3 cover instant load with cache-first + deferred favicons. Task 2 covers background-first rendering. Task 4 covers search scroll performance. Task 5 covers drag freeze. Task 6 covers resize handles and indicator removal. All spec sections addressed.

- [ ] **Placeholder scan:** No TBD, TODO, or placeholder content in any step.

- [ ] **Type consistency:** All imports reference existing functions (`hydrateLinks`, `bulkLoad`, `preloadFaviconImages`, etc.) or newly defined ones in `preload-cache.ts`. All property names match the actual API response shape (`links`, `collections`, `facets`, `linkFacets`, `settings`, `domainFavicons`).
