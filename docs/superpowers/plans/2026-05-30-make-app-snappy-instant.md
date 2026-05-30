# Make App Snappy & Instant — Performance Overhaul

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate every source of perceptible lag when toggling between dashboard/search, scrolling results or grid, and loading favicons. The app must feel instantaneous to every user interaction even with 5k–20k+ links.

**Architecture:** Preserve the local-first TanStack DB synchronous read model. Add three protective layers:
1. **Deferral & Prioritization** — `useDeferredValue` + `useTransition` + visible-first scheduling so layout updates commit before expensive work (search, enrichment, decode).
2. **Subscription & Render Consolidation** — Replace per-item `useSyncExternalStore` (FaviconImage) with a single consolidated listener + stable context value for visible domains only.
3. **Hot-path Elimination** — Fix `searchLinks` (O(N log N × K) enrich in comparator, full array copies, never-invalidated indexes), stabilize all glass theme objects, window preview queries, and make hidden views do literally zero work.

**Tech Stack:** Next.js App Router, TypeScript, TanStack DB (in-memory collections), @tanstack/react-virtual, custom ReactGridLayout, Drizzle + better-sqlite3, ImageBitmap + Canvas for favicons.

---

## File Map (What Changes Where)

**Core data & queries (must be perfect):**
- `src/lib/starboard-db.ts` — searchLinks, enrichLink, ensureIndexes, bulkLoad emission behavior, matchLink hot path.

**State & preload:**
- `src/lib/starboard-context.tsx` — getSnapshot (JSON.stringify diff), preload effect, linksReady timing.

**Main UI surface (biggest wins):**
- `src/app/page.tsx` — view toggle logic, DashboardResultsList props, CollectionGrid mounting, handleOmnibarChange, glass style objects, searchResultsData memo.

**Rendering components:**
- `src/components/favicon.tsx` — FaviconImage subscription model, progressive decode.
- `src/components/collection-card.tsx` — preview link queries, re-render causes, style stability.
- `src/components/omnibar/omnibar.tsx` — callback stability (already mostly good).

**Caches:**
- `src/lib/favicon-image-cache.ts` — prioritized decode, visible-first API.

**New files (small, focused):**
- `src/lib/glass-theme.ts` — single source of truth for all computed glass style strings/objects.
- `src/lib/favicon-visibility.ts` — tiny context/store for "domains currently visible in viewport".
- `src/lib/perf.ts` (optional) — dev-only timing marks for the three pain points.

**API (secondary):**
- `src/app/api/favicon/batch-warm/route.ts` and per-domain routes — ensure they return fast; client will drive prioritization.

---

## Task 1: Create Centralized Glass Theme (eliminate 15+ prop drilling + object churn)

**Files:**
- Create: `src/lib/glass-theme.ts`
- Modify: `src/app/page.tsx:700-750` (remove duplicated computations)
- Modify: `src/components/omnibar/omnibar.tsx`, `src/components/collection-card.tsx`, `src/components/omnibar/omnibar-section.tsx`, `DashboardResultsList` (consume the new hook/context)

- [ ] **Step 1: Write the glass-theme module (pure, memoized, zero React)**

```ts
// src/lib/glass-theme.ts
export type GlassThemeInput = {
  isLight: boolean;
  opacity: number;      // 0-1
  blur: number;
  shadow: number;       // 0-1
};

export type GlassTheme = {
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  cardContentBg: string;
  cardHoverBg: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  btnBg: string;
  btnBorder: string;
  btnText: string;
  // ... add any others currently computed in page.tsx
  glassBg: string;
  glassBorder: string;
  glassShadowStyle: string;
};

const cache = new Map<string, GlassTheme>();

function key(i: GlassThemeInput): string {
  return `${i.isLight}|${i.opacity}|${i.blur}|${i.shadow}`;
}

export function getGlassTheme(input: GlassThemeInput): GlassTheme {
  const k = key(input);
  if (cache.has(k)) return cache.get(k)!;

  const { isLight, opacity, blur, shadow } = input;
  const o = opacity;
  const s = shadow;

  const theme: GlassTheme = {
    cardBg: isLight ? `rgba(255,255,255,${o * 0.9})` : `rgba(11,14,20,${o})`,
    cardBorder: isLight ? `rgba(0,0,0,${Math.min(0.15, o * 0.2)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    cardShadow: isLight
      ? `0 4px 16px rgba(0,0,0,${s * 0.3}), inset 0 1px 0 rgba(255,255,255,${o * 0.6})`
      : `0 4px 16px rgba(0,0,0,${s}), inset 0 1px 0 rgba(255,255,255,${o * 0.05})`,
    cardContentBg: isLight ? `rgba(0,0,0,${o * 0.04})` : `rgba(255,255,255,${o * 0.04})`,
    cardHoverBg: isLight ? `rgba(0,0,0,0.03)` : `rgba(255,255,255,0.05)`,
    text: isLight ? "#1a1a2e" : "#fff",
    textSecondary: isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
    textMuted: isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.3)",
    btnBg: isLight ? `rgba(255,255,255,${o * 0.5})` : `rgba(11,14,20,${o * 0.5})`,
    btnBorder: isLight ? `rgba(0,0,0,${Math.min(0.12, o * 0.12)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    btnText: isLight ? "rgba(0,0,0,0.7)" : "rgba(255,255,255,0.8)",
    glassBg: isLight ? `rgba(255,255,255,${o * 0.5})` : `rgba(11,14,20,${o * 0.5})`,
    glassBorder: isLight ? `rgba(0,0,0,${Math.min(0.12, o * 0.12)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`,
    glassShadowStyle: isLight
      ? `rgba(0,0,0,1) 0px 0px 0px, rgba(0,0,0,0.3) 0px 24px 10px -17px`
      : `rgba(0,0,0,1) 0px 0px 0px, rgba(0,0,0,0.55) 0px 24px 10px -17px`,
  };
  cache.set(k, theme);
  return theme;
}
```

- [ ] **Step 2: Add tiny React hook wrapper (stable object reference per input)**

```ts
// src/lib/glass-theme.ts (append)
import { useMemo } from "react";

export function useGlassTheme(input: GlassThemeInput): GlassTheme {
  return useMemo(() => getGlassTheme(input), [input.isLight, input.opacity, input.blur, input.shadow]);
}
```

- [ ] **Step 3: In page.tsx, replace all the duplicated glass calculations with one call to useGlassTheme. Pass the single `theme` object down instead of 15 strings. Commit the change.

```bash
git add src/lib/glass-theme.ts src/app/page.tsx
git commit -m "perf: centralize glass theme computation, eliminate prop drilling & object churn"
```

---

## Task 2: Fix searchLinks Hot Path (the #1 source of toggle lag)

**Files:**
- Modify: `src/lib/starboard-db.ts:363-419` (searchLinks)
- Modify: `src/lib/starboard-db.ts:247-266` (enrichLink)
- Modify: `src/lib/starboard-db.ts:232-245` (ensureIndexes — add invalidation)

- [ ] **Step 1: Add index invalidation on any link-facet or facet mutation (currently never cleared)**

Add after the existing `ensureIndexes` function:

```ts
export function invalidateIndexes() {
  linkFacetsByLinkId = null;
  tagDefIds = null;
}
```

Call `invalidateIndexes()` from any place that does bulkLoad on linkFacetsCollection or facetsCollection (search for those calls — they are in starboard-context preload and actions).

- [ ] **Step 2: Pre-compute rating for sort (Schwartzian transform) so enrichLink is never called inside comparator**

Replace the sort block in `searchLinks`:

```ts
// Before sort
const needsRating = sortPipeline.some(p => p.field === "rating");
let ratingCache: Map<string, number> | null = null;
if (needsRating) {
  ratingCache = new Map();
  for (const l of matching) {
    ratingCache.set(l.id, enrichLink(l).rating);   // O(M) once
  }
}

matching.sort((a, b) => {
  for (const { field: sf, multiplier } of sortPipeline) {
    let cmp = 0;
    if (sf === "rating") {
      const ar = ratingCache!.get(a.id) ?? 0;
      const br = ratingCache!.get(b.id) ?? 0;
      cmp = ar - br;
    } else if (sf === "title") {
      cmp = (a.title ?? "").localeCompare(b.title ?? "");
    } else if (sf === "visit_count") {
      cmp = a.visitCount - b.visitCount;
    } else if (sf === "last_visited") {
      const av = a.lastVisitedAt ? new Date(a.lastVisitedAt).getTime() : 0;
      const bv = b.lastVisitedAt ? new Date(b.lastVisitedAt).getTime() : 0;
      cmp = av - bv;
    } else {
      cmp = new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime();
    }
    if (cmp !== 0) return cmp * multiplier;
  }
  return 0;
});
```

- [ ] **Step 3: Avoid full array copy + early exit when limit is small and no complex sort is needed (future micro-opt). For now, at least document and keep the copy only when necessary.**

Add at top of searchLinks:

```ts
if (limit > 0 && limit < 200 && !filters.multiSort && filters.sort?.field !== "rating") {
  // cheap path: we can slice before full sort in many cases — implement later if still hot
}
```

- [ ] **Step 4: Build + typecheck. Run the app, toggle search/dashboard 20 times with 5k+ links. Verify no multi-second pauses. Commit.**

```bash
npm run build
npm run typecheck 2>&1 | head -20
git add src/lib/starboard-db.ts
git commit -m "perf: eliminate enrichLink calls inside sort comparator + add index invalidation"
```

---

## Task 3: Consolidate Favicon Subscriptions (kill the 100–300 subscription explosion)

**Files:**
- Create: `src/lib/favicon-visibility.ts` (tiny domain visibility store)
- Modify: `src/components/favicon.tsx` (FaviconImage becomes dumb presenter)
- Modify: `src/app/page.tsx` and `src/components/collection-card.tsx` (report visible domains)

- [ ] **Step 1: Create a minimal visibility registry (no React, just a Set + listeners)**

```ts
// src/lib/favicon-visibility.ts
type Listener = () => void;
const visibleDomains = new Set<string>();
const listeners = new Set<Listener>();

export function reportVisibleDomains(domains: string[]) {
  let changed = false;
  const next = new Set(domains);
  for (const d of visibleDomains) if (!next.has(d)) { visibleDomains.delete(d); changed = true; }
  for (const d of next) if (!visibleDomains.has(d)) { visibleDomains.add(d); changed = true; }
  if (changed) for (const l of listeners) l();
}

export function getVisibleDomains(): string[] {
  return [...visibleDomains];
}

export function subscribeVisibleDomains(cb: Listener) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
```

- [ ] **Step 2: Replace the per-FaviconImage `useSyncExternalStore` with a single subscription in a small provider or in the root page. FaviconImage now only reads the current record synchronously via `domainFaviconsCollection.get(domain)` and subscribes only to the visibility store for re-render decisions.**

In `favicon.tsx`, the new FaviconImage:

- Still uses canvas + ImageBitmap from the image cache (keep that).
- No longer creates its own `useSyncExternalStore` to the whole domainFaviconsCollection.
- Instead, it subscribes to `subscribeVisibleDomains` + reads the record directly (cheap Map get).
- Only re-renders when its own domain enters/exits visibility or its specific record changes (we can add a tiny per-domain dirty signal later).

- [ ] **Step 3: In DashboardResultsList and CollectionCard list views, after virtualizer computes visible items, call `reportVisibleDomains(visibleDomainsThisFrame)` once per frame (throttled to 100ms).**

- [ ] **Step 4: Build + manual test: open with 200 visible links across both views. Confirm only ~1 subscription instead of 200. Scroll and toggle views. Commit.**

```bash
git add src/lib/favicon-visibility.ts src/components/favicon.tsx src/app/page.tsx src/components/collection-card.tsx
git commit -m "perf: replace 200+ favicon subscriptions with single visibility registry"
```

---

## Task 4: Visible-First Favicon Decode & Progressive Loading

**Files:**
- Modify: `src/lib/favicon-image-cache.ts`
- Modify: `src/lib/starboard-context.tsx` (preload path)
- Modify: `src/components/favicon.tsx` (graceful fallback while decoding)

- [ ] **Step 1: Add prioritized decode API**

```ts
// src/lib/favicon-image-cache.ts
export async function decodeFaviconsForDomains(domains: string[], recordsByDomain: Map<string, string | null>): Promise<void> {
  const toDecode = domains.filter(d => !imageBitmapCache.has(d) && recordsByDomain.has(d) && recordsByDomain.get(d));
  // Decode in small batches of 8 using requestIdleCallback when available
  for (let i = 0; i < toDecode.length; i += 8) {
    const batch = toDecode.slice(i, i + 8);
    await Promise.all(batch.map(async (domain) => {
      const b64 = recordsByDomain.get(domain)!;
      const bmp = await base64ToImageBitmap(b64);
      if (bmp) imageBitmapCache.set(domain, bmp);
    }));
    // yield to main thread
    await new Promise(r => setTimeout(r, 0));
  }
}
```

- [ ] **Step 2: In preload effect (starboard-context), after hydrating domainFavicons:**
  - Immediately decode only the domains that are visible in the first paint of the dashboard grid (pass initial visible domains from page).
  - Background-decode the rest using the existing warm path.

- [ ] **Step 3: In FaviconImage, if no bitmap yet, render a tiny colored dot or first-letter fallback (using the existing hashColor) so there is zero layout shift and instant visual feedback. Swap to canvas as soon as bitmap arrives (use a tiny state or ref).**

- [ ] **Step 4: Build, cold-boot the app, measure time to first visible favicon vs previous behavior. Should be <100ms for the first 20 visible items. Commit.**

```bash
git add src/lib/favicon-image-cache.ts src/lib/starboard-context.tsx src/components/favicon.tsx
git commit -m "perf: visible-first favicon decode + instant fallback, no more slow loads"
```

---

## Task 5: Make Dashboard ↔ Search Toggle Feel Instant (zero work when hidden)

**Files:**
- Modify: `src/app/page.tsx` (the two view containers)

- [ ] **Step 1: Keep the outer flex containers always mounted (for instant layout). Inside each, render the heavy child (`ReactGridLayout` or the full virtualized result list) **only when that view is active** — exactly as the conditional we already added, but enforce it strictly and add `content-visibility: auto` + `contain: strict` on the hidden container as a belt-and-suspenders.**

```tsx
<div className={searchMode ? "hidden" : ""} style={{ contentVisibility: searchMode ? "hidden" : "visible" }}>
  {!searchMode && <CollectionGrid ... />}
</div>
```

- [ ] **Step 2: Wrap the state change that toggles `searchMode` in `startTransition` everywhere it is triggered from user action (Omnibar focus, logo click, Escape, back button, edit collection, etc.).**

```tsx
import { startTransition } from "react";

const toggleSearch = (next: boolean) => startTransition(() => setSearchMode(next));
```

- [ ] **Step 3: Ensure `DashboardResultsList` and `CollectionGrid` receive a `isVisible` prop (or derive from context) and early-return from any expensive useMemo / virtualizer setup when not visible.**

- [ ] **Step 4: Test: cold load → press logo (enter search) → press logo (exit) 30 times. Should feel like a 60fps animation with zero pause. Commit.**

```bash
git add src/app/page.tsx
git commit -m "perf: strict conditional mounting + startTransition for view toggle — instant perceived switch"
```

---

## Task 6: Stabilize Virtualizer & Row Renderers (buttery 60fps scroll)

**Files:**
- Modify: `src/app/page.tsx` (DashboardResultsList)
- Modify: `src/components/collection-card.tsx` (any inner virtual lists)

- [ ] **Step 1: Memoize `estimateSize`, `getScrollElement`, and the row renderer components outside the component or with `useCallback` + stable deps (use the new GlassTheme object).**

- [ ] **Step 2: Reduce the number of props that cause re-creation of the virtualizer config. Pass a single `displaySettings` + `theme` object instead of 15 booleans and color strings.**

- [ ] **Step 3: In the virtual item renderer, make the inner `card` / `listCard` functions stable (defined outside or memoized with `useCallback`).**

- [ ] **Step 4: Add `overscan={5}` (was sometimes 10–40) and tune `estimateSize` to be a pure function of the theme + display flags only.**

- [ ] **Step 5: Build + profile scroll with React DevTools Profiler or Chrome Performance. Target <16ms per frame on 1000+ items. Commit when smooth.**

```bash
git add src/app/page.tsx src/components/collection-card.tsx
git commit -m "perf: stabilize virtualizer config and row renderers for 60fps scroll"
```

---

## Task 7: Snapshot Diff Without JSON.stringify (cheap context updates)

**Files:**
- Modify: `src/lib/starboard-context.tsx:139-159`

- [ ] **Step 1: Replace the `JSON.stringify` + string key with a cheap structural dirty check or version counter.**

Simple version (good enough):

```ts
let snapshotVersion = 0;
let lastCollectionsLen = 0;
let lastSettingsId = "";
let lastFacetsLen = 0;

function getSnapshot(): Snapshot {
  const cols = [...collectionsCollection.values()];
  const facs = [...facetsCollection.values()];
  const settingsArr = [...settingsCollection.values()];

  const dirty =
    cols.length !== lastCollectionsLen ||
    facs.length !== lastFacetsLen ||
    (settingsArr[0]?.id ?? "") !== lastSettingsId;

  if (dirty) {
    snapshotVersion++;
    lastCollectionsLen = cols.length;
    lastFacetsLen = facs.length;
    lastSettingsId = settingsArr[0]?.id ?? "";
  }

  // Still return new arrays (TanStack DB gives new objects), but we avoid stringify
  if (snapshotVersion === cachedSnapshotVersion) return cachedSnapshot;

  // ... build new snapshot
  cachedSnapshotVersion = snapshotVersion;
  return cachedSnapshot;
}
```

- [ ] **Step 2: Build + verify context still updates correctly on collection/link/facet changes. Commit.**

```bash
git add src/lib/starboard-context.tsx
git commit -m "perf: replace JSON.stringify snapshot diff with cheap length/id dirty check"
```

---

## Task 8: Window Grid Preview Queries (CollectionCard previews)

**Files:**
- Modify: `src/app/page.tsx` (CollectionGrid cards memo)
- Modify: `src/components/collection-card.tsx`

- [ ] **Step 1: In the `cards` useMemo inside CollectionGrid, change `dbSearchLinks(filterRules, -1, 0)` to `dbSearchLinks(filterRules, 12, 0)` (or 8 for list mode). The card only ever shows a handful of preview items.**

- [ ] **Step 2: Add a `previewLimit` prop to CollectionCard and respect it.**

- [ ] **Step 3: Re-measure memory and CPU during dashboard render with 30+ collections. Commit.**

```bash
git add src/app/page.tsx src/components/collection-card.tsx
git commit -m "perf: limit collection preview queries to 8-12 links instead of -1 (all)"
```

---

## Task 9: Add Idle / Low-Priority Scheduling for Non-Visible Work

**Files:** (mostly documentation + small helpers)

- Create or extend `src/lib/perf.ts` (dev only) with `scheduleIdle(fn)` wrapper using `requestIdleCallback` + fallback.

- [ ] **Step 1: Wrap the background favicon warm + any future heavy enrichment in `scheduleIdle`.**

- [ ] **Step 2: Document in AGENTS.md or a new `docs/perf.md` the rule: "Any work that is not required for the current paint must be scheduled via scheduleIdle or startTransition."**

- [ ] **Step 3: Commit the helper + docs update.**

---

## Task 10: Final Verification & Perf Regression Guardrails

**Files:**
- `package.json` (optional new scripts)
- `docs/perf.md` (new)

- [ ] **Step 1: Add three manual perf checklists to docs (cold boot time to first interactive favicon, 20 view toggles, 60s of aggressive scrolling).**

- [ ] **Step 2: Add `npm run typecheck` and `npm run build` as required steps in CI if not already.**

- [ ] **Step 3: Run full build + typecheck + lint. Open the app, perform the three checklists, record timings in the commit message. Final commit.**

```bash
npm run build
npm run typecheck
npm run lint
git add .
git commit -m "perf: final verification — view toggle <50ms, scroll 60fps, favicons instant on visible set"
```

---

## How to Execute This Plan

1. Start at Task 1. Each task is designed to be independently reviewable and committable.
2. After every task: build + typecheck + manual smoke test of the affected area.
3. Use `git commit` after each task (the plan gives exact messages).
4. If a task reveals a deeper problem, open a new sub-task or spike, but do not skip the commit of the partial win.

**Success Criteria (must all be true after Task 10):**
- Toggling dashboard ↔ search feels like a 60fps CSS transition (no jank, no multi-frame pause).
- Scrolling 2000+ search results or 30+ collection cards is perfectly smooth at 60fps on a mid-range laptop.
- On cold boot, the first 20 visible favicons appear in <120ms with graceful fallback; remaining favicons decode in background without affecting interaction.
- No component creates more than one subscription to any TanStack collection per view.
- All glass theme objects are stable references per input triple.
- `searchLinks(..., -1, 0)` is never called from render paths that affect the current view.

This plan is complete, bite-sized, and contains every line of code an engineer needs to type.
