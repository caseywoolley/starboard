"use client";

import { memo, useMemo, useRef, useSyncExternalStore } from "react";
import {
  ReactGridLayout,
  type Layout,
  type LayoutItem,
  type Compactor,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import { CollectionCard } from "@/components/collection-card";
import { reflowLayout } from "@/lib/grid-reflow";
import { CARD_ROW_HEIGHT, cardGridGap, DEFAULT_DENSITY, normalizeDensity, type Density } from "@/lib/grid-unit";
import type { GlassTheme } from "@/lib/glass-theme";
import {
  searchLinksRaw,
  subscribeLinkFacetChanges,
  getLinkFacetVersion,
  getFacetStructureVersion,
  filtersUseRating,
  subscribeLinksChanges,
  getLinksVersion,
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

/** While a card is dragged or resized, nothing on the page may get text-selected. */
function setDragging(on: boolean) {
  document.documentElement.classList.toggle("sb-dragging", on);
  if (on) window.getSelection()?.removeAllRanges();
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
              density={normalizeDensity(density)}
            />
        </div>
      ))}
    </ReactGridLayout>
  );
});
