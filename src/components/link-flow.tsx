"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { LinkRecord } from "@/lib/starboard-db";
import { getLinkTagCount } from "@/lib/starboard-db";
import type { GlassTheme } from "@/lib/glass-theme";
import { LinkItem } from "@/components/link-item";
import { columnsFor, distributeMasonry, estimateTileHeight, type LinkLayout } from "@/lib/link-layout";

type LinkFlowProps = {
  links: LinkRecord[];
  layout: LinkLayout;
  glass: GlassTheme;
  getScrollElement: () => HTMLElement | null;
  /** Inner width available to the flow (excluding `padding`). */
  width: number;
  gap: number;
  padding: number;
  /** Rows: vertical space between rows (0 = hairline-divided list). */
  rowGap?: number;
  /** Optional surface wrapped around each item (floating search results). */
  itemStyle?: React.CSSProperties;
  /** Vertical px the `itemStyle` surface adds (border + padding), so the item keeps its full height. */
  itemChrome?: number;
  onRatingChange: (linkId: string, rating: number) => void;
  onEditLink?: (linkId: string) => void;
  onLinkContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
};

const MASONRY_BATCH = 120;

/** Height of one grid row: its tallest content-sized tile, or the fixed item height. */
export function gridRowHeight(layout: LinkLayout, rowLinks: LinkRecord[], columnWidth: number): number {
  if (layout.flow !== "grid" || layout.kind !== "text") return layout.height ?? 0;
  let height = 0;
  for (const link of rowLinks) {
    height = Math.max(height, estimateTileHeight(layout, {
      title: link.title,
      url: link.url,
      description: link.description,
      tagCount: getLinkTagCount(link.id),
    }, columnWidth));
  }
  return height;
}

/** Distance from one grid row's top to the next, matching how rows are positioned here. */
export function gridRowPitch(
  layout: LinkLayout,
  rowLinks: LinkRecord[],
  columnWidth: number,
  gap: number,
  chrome = 0,
): number {
  return gridRowHeight(layout, rowLinks, columnWidth) + chrome + gap;
}

export const LinkFlow = memo(function LinkFlow(props: LinkFlowProps) {
  if (props.layout.flow === "columns") return <MasonryFlow {...props} />;
  return <VirtualFlow {...props} />;
});

function Item({ link, props }: { link: LinkRecord; props: LinkFlowProps }) {
  const node = (
    <LinkItem
      link={link}
      layout={props.layout}
      glass={props.glass}
      onRatingChange={props.onRatingChange}
      onEdit={props.onEditLink}
      onContextMenu={props.onLinkContextMenu}
    />
  );
  return props.itemStyle ? <div style={{ ...props.itemStyle, overflow: "hidden" }}>{node}</div> : node;
}

function VirtualFlow(props: LinkFlowProps) {
  const { links, layout, width, gap, padding, rowGap = 0, getScrollElement } = props;
  const isRows = layout.flow === "rows";
  // Text cards size to content: each grid row is measured, so it is only as tall as its tallest card.
  const contentSized = layout.flow === "grid" && layout.kind === "text";
  const columns = isRows ? 1 : columnsFor(layout, width, gap);
  const chrome = props.itemStyle ? props.itemChrome ?? 0 : 0;
  const itemH = (layout.height ?? 0) + chrome;
  const step = isRows ? itemH + rowGap : itemH + gap;
  const columnWidth = columns > 0 ? (width - gap * (columns - 1)) / columns : layout.minWidth;

  const estimateRow = useCallback((index: number) => {
    if (isRows) return step;
    return gridRowPitch(
      layout,
      links.slice(index * columns, index * columns + columns),
      columnWidth,
      gap,
      chrome,
    );
  }, [isRows, step, links, columns, layout, columnWidth, gap, chrome]);

  const virtualizer = useVirtualizer({
    count: Math.ceil(links.length / columns),
    getScrollElement,
    estimateSize: estimateRow,
    overscan: Math.max(2, Math.ceil(24 / columns)),
  });
  useEffect(() => { virtualizer.measure(); }, [estimateRow, columns, virtualizer]);

  return (
    <div style={{ height: virtualizer.getTotalSize() + (isRows ? 0 : padding), position: "relative" }}>
      {virtualizer.getVirtualItems().map((row) => {
        const start = row.index * columns;
        const items = links.slice(start, start + columns);
        return (
          <div
            key={row.index}
            data-index={row.index}
            ref={contentSized ? virtualizer.measureElement : undefined}
            style={{
              position: "absolute", top: 0, left: 0, width: "100%", height: contentSized ? undefined : step,
              transform: `translateY(${row.start + (isRows ? 0 : padding)}px)`, boxSizing: "border-box",
              padding: isRows ? `0 ${padding}px ${rowGap}px` : `0 ${padding}px ${gap}px`,
              ...(isRows ? null : { display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gap }),
              contain: "layout style paint",
            }}
          >
            {items.map((link) => <Item key={link.id} link={link} props={props} />)}
          </div>
        );
      })}
    </div>
  );
}

function MasonryFlow(props: LinkFlowProps) {
  const { links, layout, width, gap, padding, getScrollElement } = props;
  const [limit, setLimit] = useState(MASONRY_BATCH);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const columns = columnsFor(layout, width, gap);
  const columnWidth = columns > 0 ? (width - gap * (columns - 1)) / columns : layout.minWidth;
  const visible = links.length > limit ? links.slice(0, limit) : links;

  const cols = useMemo(() => {
    const heights = visible.map((l) =>
      estimateTileHeight(layout, { title: l.title, url: l.url, description: l.description, tagCount: getLinkTagCount(l.id) }, columnWidth),
    );
    return distributeMasonry(visible, heights, columns, gap);
  }, [visible, layout, columnWidth, columns, gap]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || links.length <= limit) return;
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + MASONRY_BATCH); },
      { root: getScrollElement(), rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [links.length, limit, getScrollElement]);

  return (
    <div style={{ padding: `${padding}px` }}>
      <div style={{ display: "flex", gap, alignItems: "flex-start" }}>
        {cols.map((col, i) => (
          <div key={i} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap }}>
            {col.map((link) => <Item key={link.id} link={link} props={props} />)}
          </div>
        ))}
      </div>
      {links.length > limit && <div ref={sentinelRef} style={{ height: 1 }} />}
    </div>
  );
}
