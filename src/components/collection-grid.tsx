"use client";

import { memo, useMemo, useSyncExternalStore } from "react";
import {
  ReactGridLayout,
  type Layout,
  type LayoutItem,
} from "react-grid-layout";
import { absoluteStrategy } from "react-grid-layout/core";
import { CollectionCard } from "@/components/collection-card";
import type { GlassTheme } from "@/lib/glass-theme";
import {
  searchLinksRaw,
  subscribeLinkFacetChanges,
  getLinkFacetVersion,
  getFacetStructureVersion,
  filtersUseRating,
} from "@/lib/starboard-db";

import "react-grid-layout/css/styles.css";

export const GRID_MARGIN = 16;
export const COL_UNIT = 64;
export const REFERENCE_COLS = 24;
export const ROW_HEIGHT = 80;

export const CollectionGrid = memo(function CollectionGrid({
  collections,
  onEdit,
  onDelete,
  glass,
  gridWidth,
  gridCols,
  collectionLayouts,
  saveLayoutDebounced,
  linksReady,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
}: {
  collections: any[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  glass: GlassTheme;
  gridWidth: number;
  gridCols: number;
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
          const linkResult = searchLinksRaw(filterRules, PREVIEW_LIMIT, 0);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collections, linksReady, facetVersion]);

  return (
    <ReactGridLayout
      className="collection-grid"
      width={gridWidth || 1200}
      gridConfig={{
        cols: gridCols,
        rowHeight: ROW_HEIGHT,
        margin: [GRID_MARGIN, GRID_MARGIN],
        containerPadding: [0, 0],
      }}
      dragConfig={{ handle: ".collection-drag-handle" }}
      resizeConfig={{ handles: ["n", "s", "e", "w", "ne", "nw", "se", "sw"] }}
      layout={collectionLayouts}
      onDragStop={(layout) => saveLayoutDebounced(layout)}
      onResizeStop={(layout) => saveLayoutDebounced(layout)}
      positionStrategy={absoluteStrategy}
    >
      {cards.map(({ key, collection, previewLinks, totalCount }) => (
        <div key={key} className="collection-grid-item">
           <CollectionCard
              collection={collection}
              links={previewLinks}
              totalCount={totalCount}
               onEdit={(id) => onEdit(id)}
              onDelete={onDelete}
              glass={glass}
              linksReady={linksReady}
              onRatingChange={onRatingChange}
              onEditLink={onEditLink}
              onLinkContextMenu={onLinkContextMenu}
            />
        </div>
      ))}
    </ReactGridLayout>
  );
});
