# Performance Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Starboard boot near-instantly, switch views instantly, and scroll smoothly by removing favicon data from the boot payload, eliminating redundant full-dataset work, and cutting per-row paint/subscription cost.

**Architecture:** Targeted surgical fixes to the existing local-first TanStack DB architecture. Favicons become plain cacheable `<img>` URLs. `searchLinks` gains a raw (non-enriched) mode with precomputed sort keys; enrichment happens per visible row. Invalidation becomes per-link for ratings. Dashboard grid stays mounted during search. Blur applied once per container.

**Tech Stack:** Next.js 16, React 19, TanStack DB, TanStack Virtual, Vitest.

**Spec:** `docs/superpowers/specs/2026-06-10-performance-overhaul-design.md`

---

### Task 1: Lean preload payload (strip favicon base64)

**Files:**
- Modify: `src/app/api/preload/route.ts`
- Modify: `src/lib/starboard-context.tsx` (preload effect)
- Modify: `src/lib/preload-cache.ts` (store text hash)

- [ ] **Step 1:** In `src/app/api/preload/route.ts`, select only lightweight favicon columns (no `faviconData`):

```ts
db.select({
  domain: domainFavicons.domain,
  userId: domainFavicons.userId,
  faviconSource: domainFavicons.faviconSource,
  lastFetchedAt: domainFavicons.lastFetchedAt,
  updatedAt: domainFavicons.updatedAt,
}).from(domainFavicons).where(eq(domainFavicons.userId, TEMP_USER_ID)).all(),
```

Response shape stays `domainFavicons: [...]` but each record has `faviconData: null` implied (client type allows null). Map records to include `faviconData: null` explicitly to satisfy `DomainFaviconRecord`.

- [ ] **Step 2:** In `starboard-context.tsx`: remove `await preloadFaviconImages(...)` (line 211) and its import. Hydrate favicons as lightweight records.

- [ ] **Step 3:** Skip redundant re-hydration. Fetch as text, hash it (djb2), compare with hash of cached payload stored in IndexedDB. If equal → skip `bulkLoad` + cache write entirely.

```ts
function hashString(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h;
}
// in preload effect:
const text = await res.text();
const freshHash = hashString(text);
if (freshHash !== getCachedPreloadHash()) {
  const data = JSON.parse(text);
  hydrateLinks(data.links ?? []); /* ...etc... */
  updatePreloadCache(data, freshHash).catch(() => {});
}
```

`preload-cache.ts`: add `hash` to the stored record, expose `getCachedPreloadHash(): number | null`, and `updatePreloadCache(data, hash)`.

- [ ] **Step 4:** Verify: `npm run build` passes; cold load network tab shows preload payload ~1-2 MB.

- [ ] **Step 5:** Commit: `perf: strip favicon data from preload, skip redundant rehydration`

### Task 2: Favicons as plain cacheable `<img>`

**Files:**
- Rewrite: `src/components/favicon.tsx` (FaviconImage → `<img>`; delete GridFavicon, canvas, subscriptions, per-row fetch)
- Delete: `src/lib/favicon-image-cache.ts`
- Modify: `src/app/api/favicon/[domain]/route.ts` (short cache for fallbacks)
- Modify: `src/lib/starboard-context.tsx` (bustFaviconCache still works)

- [ ] **Step 1:** New `FaviconImage`: renders `<img src={`/api/favicon/${domain}${v ? `?v=${v}` : ""}`} loading="lazy" decoding="async">` with the existing letter-placeholder shown until load and on error. Cache-bust version comes from a tiny module store (`faviconVersions: Map<string, number>` + subscribe), bumped only by `bustFaviconCache(domain)` (manual favicon mutations — rare). Keep `extractDomain`, `hashColor`, the manager button + `FaviconManagerPortal` unchanged.

- [ ] **Step 2:** Delete `src/lib/favicon-image-cache.ts` and all imports of it. Remove `GridFavicon`.

- [ ] **Step 3:** In `[domain]/route.ts` `serveImage`, serve fallbacks with `max-age=3600` (not immutable year) so missing favicons retry later.

- [ ] **Step 4:** Verify build + favicons render in dev; commit: `perf: favicons as cacheable img URLs, delete base64 decode pipeline`

### Task 3: Tame warmFaviconCache

**Files:**
- Modify: `src/lib/starboard-context.tsx` (chunked, idle-scheduled)
- Modify: `src/app/api/favicon/batch-warm/route.ts` (stop returning base64)

- [ ] **Step 1:** batch-warm route returns `{ results: [{ domain, ok: boolean }] }` (no base64).
- [ ] **Step 2:** Client chunks uncached domains into groups of 50, sends sequentially, scheduled via `requestIdleCallback` (fallback `setTimeout 500`). After each chunk, bulkLoad lightweight records (`faviconData: null`) so the uncached check stays accurate.
- [ ] **Step 3:** Verify + commit: `perf: chunk favicon warm requests, schedule at idle`

### Task 4: searchLinks raw mode + precomputed sort keys + per-link invalidation

**Files:**
- Modify: `src/lib/starboard-db.ts`
- Create: `src/lib/starboard-db.test.ts`
- Modify: `src/lib/starboard-context.tsx` (`notifyLinkFacetChange(linkId)` callers)

- [ ] **Step 1:** Write failing tests covering: `searchLinksRaw` returns unenriched sorted links honoring limit; rating sort uses precomputed map (correct order with overrides); date filters parsed once (correctness); per-link version bumps (`getLinkVersion`).

- [ ] **Step 2:** Implement in `starboard-db.ts`:
  - `export function getLinkRatingValue(linkId): number` (override-aware, used by sort + enrich).
  - In `searchLinks`/`searchLinksRaw`: precompute `const ratingMap = new Map(...)` only when sort includes `rating`; parse all `filters.dateFilters` bounds once before the filter loop; cache per-link timestamps in a module `WeakMap<LinkRecord, {cap:number; vis:number; mod:number}>`.
  - `export function searchLinksRaw(filters, limit, offset): { links: LinkRecord[]; total: number }` — filter + sort + slice, no enrichment. `searchLinks` becomes `searchLinksRaw` + `slice.map(enrichLink)` (existing signature preserved).
  - `export { enrichLink }`.
  - Per-link versions: `const linkVersions = new Map<string, number>()`; `notifyLinkFacetChange(linkId?: string)` bumps global and per-link version; `getLinkVersion(id)`. Add `getFacetStructureVersion()` + bump only in `invalidateLinkFacetIndexes()` (tag add/remove), separate from rating override notifications.
  - `export function filtersUseRating(filters): boolean` (sort field rating or ratingFilters non-empty).

- [ ] **Step 3:** Run tests → pass. Update `updateRating` in context to call `notifyLinkFacetChange(linkId)`.

- [ ] **Step 4:** Commit: `perf: raw search mode, precomputed sort keys, per-link facet versions`

### Task 5: Wire raw search + per-link invalidation into page.tsx

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/components/link-item.tsx` (accept raw LinkRecord, self-enrich)

- [ ] **Step 1:** `LinkItem` accepts `link: LinkRecord`, subscribes per-link: `const v = useSyncExternalStore(subscribeLinkFacetChanges, () => getLinkVersion(link.id)); const enriched = useMemo(() => enrichLink(link), [link, v]);` Render from `enriched`.

- [ ] **Step 2:** `searchResultsData` uses `searchLinksRaw(debouncedFilters, -1, 0)`; memo deps: `[deferredSearchMode, debouncedFilters]` plus `linkFacetVersion` **only when** `filtersUseRating(debouncedFilters)` (implement by including `filtersUseRating(debouncedFilters) ? linkFacetVersion : 0` in deps).

- [ ] **Step 3:** `CollectionGrid` cards memo: `dbSearchLinks → searchLinksRaw(filterRules, 30, 0)`; deps swap `linkFacetVersion` for `facetStructureVersion` (+ rating version only for rating-dependent collections, same pattern).

- [ ] **Step 4:** `allLinksForSuggest` → new cheap derivation: tags from `facetsCollection`/`linkFacetsCollection` directly, domains from raw `linksCollection` urls; deps `[linksReady, facetStructureVersion]`.

- [ ] **Step 5:** Verify: typing in search, star clicks (only affected rows re-render — React DevTools), rating-sorted collections still reorder on rating change. Commit: `perf: lazy row enrichment + per-link invalidation in views`

### Task 6: Keep dashboard mounted; instant view switching

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/components/collection-card.tsx` (zero-width guard)

- [ ] **Step 1:** Remove `{!searchMode && ...}` around `<CollectionGrid />` (line 979) — grid stays mounted inside the already-`hidden` `<main>`. Same for the empty-state branch.
- [ ] **Step 2:** Guard ResizeObserver width updates in `collection-card.tsx` and `DashboardResultsList` against `0` (hidden container) to avoid column churn while hidden.
- [ ] **Step 3:** Verify toggle does not remount cards (DevTools profiler). Commit: `perf: keep dashboard grid mounted during search`

### Task 7: Blur once per container; remove measureElement

**Files:**
- Modify: `src/app/page.tsx` (DashboardResultsList)
- Modify: `src/components/collection-card.tsx`

- [ ] **Step 1:** Remove `backdropFilter`/`WebkitBackdropFilter` from per-row styles in both list and grid branches of `DashboardResultsList`; add them once to the scroll container div (`contentRef`).
- [ ] **Step 2:** Remove `ref={virtualizer.measureElement}` from collection-card rows (heights are uniform; `estimateSize` already exact).
- [ ] **Step 3:** Verify glass look preserved; scroll trace clean. Commit: `perf: single-container backdrop blur, drop row measurement`

### Task 8: StarRating statics + CSS hover

**Files:**
- Modify: `src/components/star-rating.tsx`
- Modify: `src/app/globals.css`
- Modify: `src/app/page.tsx`, `src/components/link-item.tsx`, `src/components/collection-card.tsx` (hover handlers → CSS)

- [ ] **Step 1:** Move bounce keyframes to `globals.css` as `@keyframes sb-star-bounce`; replace per-instance `<style>` and per-star `<defs>` with one shared `<svg width=0 height=0><defs><linearGradient id="sb-star-grad">…` rendered once (module-level singleton component included in `StarRating` only when first mounted — or simply render the defs block in `page.tsx` root). Stars reference `url(#sb-star-grad)`.
- [ ] **Step 2:** Replace `onMouseEnter/onMouseLeave` inline-style writes on header buttons (page.tsx), card items (link-item.tsx), and the collection-card edit button with CSS classes + CSS custom properties (e.g. `.sb-hover-btn { background: var(--hbg); } .sb-hover-btn:hover { background: var(--hbg-hover); color: var(--htext-hover); }`).
- [ ] **Step 3:** Verify hover/animation visuals; commit: `perf: hoist star rating statics, compositor-only hover`

### Task 9: Cleanups — snapshot dirty flag, state dedupe, indexed removeTag, lazy chrono

**Files:**
- Modify: `src/lib/starboard-context.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/lib/omnibar-nlp.ts`

- [ ] **Step 1:** `getSnapshot`: replace `JSON.stringify` diff with a dirty flag set inside `subscribeToCollections` callback wrapper; rebuild snapshot only when dirty.
- [ ] **Step 2:** page.tsx: delete `const [collections, setCollections] = useState(queryCollections)` + mirror effect; use `queryCollections` directly.
- [ ] **Step 3:** `removeTag`: look up the link's facets via exported indexed helper instead of scanning all 27k linkFacets.
- [ ] **Step 4:** `omnibar-nlp.ts`: load `chrono-node` via dynamic `import()` on first use (async warm at idle); synchronous fallback returns null parse until loaded.
- [ ] **Step 5:** Run `npm run test && npm run build`; commit: `perf: snapshot dirty flag, misc hot-path cleanups`

### Task 10: Final verification

- [ ] `npm run test` — all green.
- [ ] `npm run build` — clean.
- [ ] Manual checklist: preload < 2 MB; instant boot from cache; dashboard↔search instant both ways; smooth scroll; star click re-renders only affected rows; favicon manager (refetch/upload/toggle/remove) still works; tags, edit panel, context menu, dnd reordering, import unaffected.
