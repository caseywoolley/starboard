"use client";

import { memo, useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import {
  ReactGridLayout,
  type Layout,
  type LayoutItem,
  type Compactor,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import { CollectionCard } from "@/components/collection-card";
import { reflowLayout } from "@/lib/grid-reflow";
import { fitToContent, rowsForContentHeight, rowsForVisiblePage } from "@/lib/card-fit";
import { columnsFor, estimateTileHeight, layoutFromDisplay } from "@/lib/link-layout";
import {
  CARD_HEADER_HEIGHT,
  CARD_ROW_HEIGHT,
  cardGridGap,
  cardLinkPadding,
  DEFAULT_DENSITY,
  linkGap,
  normalizeDensity,
  type Density,
} from "@/lib/grid-unit";
import type { GlassTheme } from "@/lib/glass-theme";
import {
  searchLinksRaw,
  subscribeLinkFacetChanges,
  getLinkFacetVersion,
  getFacetStructureVersion,
  filtersUseRating,
  subscribeLinksChanges,
  getLinksVersion,
  getLinkTagCount,
} from "@/lib/starboard-db";

import "react-grid-layout/css/styles.css";

type CardEntry = {
  key: string;
  rulesKey: string;
  displayKey: string;
  dataKey: string;
  collection: { id: string; name: string; filterRules: any; displaySettings: any };
  previewLinks: any[];
  totalCount: number;
};

export const GRID_MARGIN = 16;
export const COL_UNIT = 64;
export const REFERENCE_COLS = 24;
export const ROW_HEIGHT = CARD_ROW_HEIGHT;

/**
 * No auto-compaction: cards stay where they're dropped, but while a card is
 * dragged/resized the compactor reflows the cards it overlaps out of the way
 * (swapping into the dragged card's old spot when possible) so nothing is ever
 * pushed past the bottom of the page or outside the columns.
 */
function buildReflowCompactor(opts: {
  maxRows: number;
  activeId: () => string | null;
  start: () => Layout | null;
}): Compactor {
  const { maxRows, activeId, start } = opts;
  return {
    type: null,
    allowOverlap: false,
    preventCollision: false,
    compact(layout, cols) {
      const id = activeId();
      const startLayout = start();
      if (!id || !startLayout) return layout;
      const item = layout.find((l) => l.i === id);
      if (!item) return layout;
      return reflowLayout({
        start: [...startLayout],
        id,
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
        cols,
        maxRows,
      }).map((l) => ({ ...l }));
    },
  };
}

export type DragPoint = { x: number; y: number } | null;

function pointOf(e: Event): DragPoint {
  const t = (e as TouchEvent).changedTouches?.[0] ?? (e as MouseEvent);
  return typeof t?.clientX === "number" ? { x: t.clientX, y: t.clientY } : null;
}

/** While a card is dragged or resized, nothing on the page may get text-selected.
 *  The page stops clipping so the card can travel to a dashboard tab; reserve
 *  the scrollbar's width as padding so the grid does not re-measure (and shift)
 *  when the scrollbar disappears. */
function setDragging(on: boolean) {
  const root = document.documentElement;
  if (on) {
    const main = document.querySelector<HTMLElement>('[data-testid="dashboard-main"]');
    const gutter = main ? Math.max(0, main.offsetWidth - main.clientWidth) : 0;
    root.style.setProperty("--sb-drag-gutter", `${gutter}px`);
    window.getSelection()?.removeAllRanges();
  } else {
    root.style.removeProperty("--sb-drag-gutter");
  }
  root.classList.toggle("sb-dragging", on);
}

/**
 * Alt/Option-drag modifier state. react-grid-layout passes the raw event as the
 * 5th callback argument (the 4th one is the layout placeholder).
 */
function isAltDrag(event: unknown): boolean {
  const e = event as { altKey?: boolean; nativeEvent?: { altKey?: boolean } } | null | undefined;
  if (!e) return false;
  return !!(e.altKey || e.nativeEvent?.altKey);
}

/** Total height the links need inside a card at a given inner width. */
function contentHeightFor(links: any[], display: any, innerWidth: number, density: Density): number {
  if (links.length === 0) return 0;
  const isList = layoutFromDisplay(display).flow === "rows";
  const gap = isList ? 0 : linkGap(density);
  const padding = isList ? 0 : cardLinkPadding(density);
  const layout = layoutFromDisplay(display, { width: innerWidth || undefined, gap, density });
  if (layout.flow === "rows") return links.length * (layout.height ?? 0);

  const columns = columnsFor(layout, innerWidth, gap);
  const columnWidth = columns > 0 ? (innerWidth - gap * (columns - 1)) / columns : layout.minWidth;
  const heightOf = (link: any) => estimateTileHeight(layout, {
    title: link.title,
    url: link.url,
    description: link.description,
    tagCount: getLinkTagCount(link.id),
  }, columnWidth);

  if (layout.flow === "columns") {
    const heights: number[] = Array.from({ length: columns }, () => 0);
    const counts: number[] = Array.from({ length: columns }, () => 0);
    links.forEach((link) => {
      let c = 0;
      for (let k = 1; k < heights.length; k++) if (heights[k] < heights[c]) c = k;
      heights[c] += heightOf(link);
      counts[c]++;
    });
    const tallest = heights.reduce((max, h, i) => Math.max(max, h + Math.max(0, counts[i] - 1) * gap), 0);
    return padding * 2 + tallest;
  }

  let height = padding * 2;
  for (let i = 0; i < links.length; i += columns) {
    const row = links.slice(i, i + columns);
    const rowHeight = layout.flow === "grid" && layout.kind === "text"
      ? Math.max(...row.map(heightOf))
      : layout.height ?? 0;
    height += rowHeight;
    if (i + columns < links.length) height += gap;
  }
  return height;
}

export const CollectionGrid = memo(function CollectionGrid({
  collections,
  onEdit,
  onDelete,
  glass,
  gridWidth,
  gridCols,
  rowHeight = ROW_HEIGHT,
  maxRows = Infinity,
  collectionLayouts,
  saveLayoutDebounced,
  linksReady,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
  onCardDrag,
  onCardDrop,
  onDisplayChange,
  onDuplicate,
  onRename,
  cleanView = false,
  density = DEFAULT_DENSITY,
}: {
  /** Pointer position while a card is dragged (for dashboard-tab drop targets). */
  onCardDrag?: (id: string, point: DragPoint) => void;
  /** Return true when the drop was handled elsewhere (e.g. moved to another dashboard). */
  onCardDrop?: (id: string, point: DragPoint) => boolean;
  onDisplayChange?: (id: string, setting: "viewMode" | "size", value: string) => void;
  onDuplicate?: (id: string) => void;
  /** Commits a renamed collection. */
  onRename?: (id: string, name: string) => void;
  /** Spacing density (5 steps, 2 = balanced). */
  density?: Density;
  /** Link-first presentation: hidden headers, large Google-style favicon tiles. */
  cleanView?: boolean;
  collections: any[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  glass: GlassTheme;
  gridWidth: number;
  gridCols: number;
  /** Row height; a fixed page passes viewport-height / maxRows. */
  rowHeight?: number;
  maxRows?: number;
  collectionLayouts: LayoutItem[];
  saveLayoutDebounced: (layout: Layout) => void;
  linksReady: boolean;
  onRatingChange?: (linkId: string, rating: number) => void;
  onEditLink?: (linkId: string) => void;
  onLinkContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  // Cards are fully virtualized lists (only visible rows render to the DOM),
  // so load every matching link to keep the card scrollable through its full
  // content. -1 means "unlimited" in searchLinksRaw.
  const PREVIEW_LIMIT = -1;
  const gridMargin = cardGridGap(normalizeDensity(density));

  // The reflow compactor reflows from the layout captured at drag/resize start.
  // `activeIdRef` is set while a drag/resize is in flight and cleared only after
  // RGL has produced its final (already-compacted) layout, so the last compact
  // pass during onDragStop/onResizeStop still reflows.
  const activeIdRef = useRef<string | null>(null);
  const startLayoutRef = useRef<Layout | null>(null);
  const compactor = useMemo(
    () =>
      buildReflowCompactor({
        maxRows,
        activeId: () => activeIdRef.current,
        start: () => startLayoutRef.current,
      }),
    [maxRows],
  );
  const originalCardIdRef = useRef<string | null>(null);
  const duplicateOnDropRef = useRef(false);

  const anyCollectionUsesRating = useMemo(
    () =>
      collections.some((col: any) => {
        const fr = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : col.filterRules;
        return fr ? filtersUseRating(fr) : false;
      }),
    [collections],
  );

  // Internal subscription with relevance-aware snapshot: rating changes only
  // produce a new snapshot when some collection actually uses ratings; tag
  // structure changes always do. A star click on a non-rating dashboard
  // costs zero grid work.
  const facetVersion = useSyncExternalStore(
    subscribeLinkFacetChanges,
    () => (anyCollectionUsesRating ? getLinkFacetVersion() : getFacetStructureVersion()),
    () => 0,
  );
  const linksVersion = useSyncExternalStore(subscribeLinksChanges, getLinksVersion, () => 0);

  // Card entries are reused across renders when nothing they depend on changed,
  // so renaming or moving one card doesn't re-run every card's search, and the
  // memoized CollectionCard skips re-rendering untouched cards.
  const cacheRef = useRef(new Map<string, CardEntry>());
  const cards = useMemo(() => {
    const prev = cacheRef.current;
    const next = new Map<string, CardEntry>();
    for (const col of collections) {
      const filterRules = typeof col.filterRules === "string" ? JSON.parse(col.filterRules) : (col.filterRules || null);
      const displaySettings = typeof col.displaySettings === "string" ? JSON.parse(col.displaySettings) : col.displaySettings;
      const old = prev.get(col.id);
      const rulesKey = JSON.stringify(filterRules);
      const displayKey = JSON.stringify(displaySettings);
      if (
        old &&
        old.rulesKey === rulesKey &&
        old.dataKey === `${linksVersion}:${facetVersion}:${linksReady}`
      ) {
        const sameMeta = old.collection.name === col.name && old.displayKey === displayKey;
        next.set(col.id, sameMeta ? old : {
          ...old,
          displayKey,
          collection: { id: col.id, name: col.name, filterRules, displaySettings },
        });
        continue;
      }
      let previewLinks: any[] = [];
      let totalCount = 0;
      try {
        if (filterRules) {
          const linkResult = searchLinksRaw(filterRules, PREVIEW_LIMIT, 0);
          previewLinks = linkResult.links;
          totalCount = linkResult.total;
        }
      } catch (e) {}
      next.set(col.id, {
        key: col.id,
        rulesKey,
        displayKey,
        dataKey: `${linksVersion}:${facetVersion}:${linksReady}`,
        collection: { id: col.id, name: col.name, filterRules, displaySettings },
        previewLinks,
        totalCount,
      });
    }
    cacheRef.current = next;
    return [...next.values()];
  }, [collections, linksReady, facetVersion, linksVersion]);

  /** One-shot grow: make every link in the card visible, no overlap, no pushing. */
  const handleSnapToFit = useCallback((id: string) => {
    const entry = cards.find((c) => c.key === id);
    const item = collectionLayouts.find((l) => l.i === id);
    if (!entry || !item) return;
    const level = normalizeDensity(density);
    const containerWidth = gridWidth || 1200;
    const cellWidth = (containerWidth - gridMargin * (gridCols - 1)) / gridCols;
    const isList = layoutFromDisplay(entry.collection.displaySettings).flow === "rows";
    // The rendered link list knows its true content height; the estimate can be
    // off by a whole column (and therefore many rows) near a width breakpoint.
    // Measure the current width from the DOM and only estimate when widening.
    const cardEl = typeof document === "undefined"
      ? null
      : [...document.querySelectorAll<HTMLElement>("[data-collection-id]")]
          .find((el) => el.dataset.collectionId === id) ?? null;
    const scroller = cardEl?.querySelector<HTMLElement>("[data-whole-rows]") ?? null;
    const measuredContentHeight = scroller?.scrollHeight ?? null;
    const heightForWidth = (w: number) => {
      const cardWidth = Math.round(cellWidth * w + gridMargin * (w - 1));
      const innerWidth = Math.max(0, cardWidth - (isList ? 0 : 2 * cardLinkPadding(level)));
      const contentHeight = measuredContentHeight !== null && w === Math.round(item.w)
        ? measuredContentHeight
        : contentHeightFor(entry.previewLinks, entry.collection.displaySettings, innerWidth, level);
      return rowsForContentHeight(contentHeight, {
        rowHeight,
        gap: gridMargin,
        headerHeight: CARD_HEADER_HEIGHT,
      });
    };
    // The grid element is only as tall as its current content, so it cannot be
    // the page limit. Use the visible page bottom instead: a bottom-row card
    // may use the free rows below the grid while still ending on screen.
    const gridEl = typeof document === "undefined"
      ? null
      : cardEl?.closest<HTMLElement>(".react-grid-layout")
        ?? document.querySelector<HTMLElement>(".react-grid-layout");
    const mainRect = typeof document === "undefined"
      ? null
      : document.querySelector<HTMLElement>('[data-testid="dashboard-main"]')?.getBoundingClientRect() ?? null;
    const gridRect = gridEl?.getBoundingClientRect() ?? null;
    const visibleRows = mainRect && gridRect
      ? rowsForVisiblePage({
          gridTop: gridRect.top,
          pageBottom: mainRect.bottom,
          rowHeight,
          gap: gridMargin,
        })
      : 0;
    const pageRows = visibleRows > 0
      ? visibleRows
      : Number.isFinite(maxRows)
        ? maxRows
        : 1000;
    const result = fitToContent({
      box: { x: item.x, y: item.y, w: item.w, h: item.h },
      obstacles: collectionLayouts.filter((l) => l.i !== id).map(({ x, y, w, h }) => ({ x, y, w, h })),
      cols: gridCols,
      rows: pageRows,
      minW: item.minW ?? 2,
      minH: item.minH ?? 2,
      heightForWidth,
    });
    saveLayoutDebounced(collectionLayouts.map((l) =>
      l.i === id ? { ...l, w: result.box.w, h: result.box.h } : l,
    ));
  }, [cards, collectionLayouts, density, gridWidth, gridMargin, gridCols, rowHeight, maxRows, saveLayoutDebounced]);

  return (
    <ReactGridLayout
      className="collection-grid"
      width={gridWidth || 1200}
      gridConfig={{
        cols: gridCols,
        rowHeight,
        maxRows,
        margin: [gridMargin, gridMargin],
        containerPadding: [0, 0],
      }}
      dragConfig={{ handle: ".collection-drag-handle", cancel: ".collection-no-drag" }}
      resizeConfig={{ handles: ["n", "s", "e", "w", "ne", "nw", "se", "sw"] }}
      compactor={compactor}
      layout={collectionLayouts}
      onDragStart={(layout, _o, item, _p, e) => {
        setDragging(true);
        startLayoutRef.current = layout.map((l) => ({ ...l }));
        activeIdRef.current = item?.i ?? null;
        duplicateOnDropRef.current = isAltDrag(e);
        originalCardIdRef.current = item?.i ?? null;
      }}
      onDrag={(_l, _o, item, _p, e) => { if (item) onCardDrag?.(item.i, pointOf(e)); }}
      onDragStop={(layout, _o, item, _p, e) => {
        setDragging(false);
        const altDrag = duplicateOnDropRef.current;
        const originalId = originalCardIdRef.current;
        const startLayout = startLayoutRef.current;
        duplicateOnDropRef.current = false;
        originalCardIdRef.current = null;
        activeIdRef.current = null;
        startLayoutRef.current = null;

        // Dropped on a dashboard tab: the card moved there, nothing else to do.
        if (item && onCardDrop?.(item.i, pointOf(e))) return;

        if (altDrag && originalId) {
          // Alt-drag duplicates instead of moving: the original stays put.
          onDuplicate?.(originalId);
          if (startLayout) saveLayoutDebounced(startLayout);
          return;
        }

        saveLayoutDebounced(layout);
      }}
      onResizeStart={(layout, _o, item) => {
        setDragging(true);
        startLayoutRef.current = layout.map((l) => ({ ...l }));
        activeIdRef.current = item?.i ?? null;
      }}
      onResizeStop={(layout) => {
        setDragging(false);
        saveLayoutDebounced(layout);
        activeIdRef.current = null;
        startLayoutRef.current = null;
      }}
      positionStrategy={absoluteStrategy}
    >
      {cards.map(({ key, collection, previewLinks, totalCount }) => (
        <div key={key} className="collection-grid-item">
           <CollectionCard
              collection={collection}
              links={previewLinks}
              totalCount={totalCount}
              onEdit={onEdit}
              onDelete={onDelete}
              glass={glass}
              linksReady={linksReady}
              onRatingChange={onRatingChange}
              onEditLink={onEditLink}
              onLinkContextMenu={onLinkContextMenu}
              onDisplayChange={onDisplayChange}
              onDuplicate={onDuplicate}
              onRename={onRename}
              onSnapToFit={handleSnapToFit}
              cleanView={cleanView}
              density={normalizeDensity(density)}
            />
        </div>
      ))}
    </ReactGridLayout>
  );
});
