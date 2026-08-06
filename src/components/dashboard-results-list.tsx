"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { InboxIcon } from "@/components/icons";
import { LinkItem, getLinkItemHeight, SIZE_SCALES } from "@/components/link-item";
import { getSize } from "@/types";
import type { DisplaySettings } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";
import type { LinkRecord } from "@/lib/starboard-db";

export const DashboardResultsList = memo(function DashboardResultsList({
  results,
  hasSearched,
  textQuery,
  display,
  glass,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
}: {
  results: LinkRecord[];
  hasSearched: boolean;
  textQuery: string;
  display: DisplaySettings;
  glass: GlassTheme;
  onRatingChange: (linkId: string, rating: number) => void;
  onEditLink: (linkId: string) => void;
  onLinkContextMenu: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        // Ignore 0-width reports from hidden containers (display:none during
        // view switching) — keeps column count stable while not visible.
        if (entry.contentRect.width > 0) setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const opacityPct = glass.opacity;
  const isLight = glass.isLight;

  const searchCardBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.9})`
    : `rgba(11, 14, 20, ${opacityPct})`;
  const searchCardBorder = isLight
    ? `rgba(0, 0, 0, ${Math.min(0.15, opacityPct * 0.2)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, opacityPct * 0.13)})`;
  const searchCardShadow = isLight
    ? `0 4px 16px rgba(0, 0, 0, ${glass.shadowValue * 0.3}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.6})`
    : `0 4px 16px rgba(0, 0, 0, ${glass.shadowValue}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.05})`;

  const sizeKey = getSize(display);
  const scale = SIZE_SCALES[sizeKey];
  const isList = display.viewMode === "list";

  const searchRowHeight = getLinkItemHeight(display) + (isList ? 8 : 0);
  const searchGAP = scale.gap;
  const minCardWidth = (display.showTitle || display.showDescription || display.showRating) ? 160 : scale.favicon + 24;
  const searchColumns = isList ? 1 : Math.max(1, Math.floor((containerWidth - 24 + searchGAP) / (minCardWidth + searchGAP)));

  const searchGetScrollElement = useCallback(() => contentRef.current, []);
  const searchEstimateSize = useCallback(() => searchRowHeight + searchGAP, [searchRowHeight, searchGAP]);

  const searchOverscan = Math.min(10, Math.ceil(40 / Math.max(1, searchColumns)));

  const searchVirtualizer = useVirtualizer({
    count: results.length === 0 ? 0 : Math.ceil(results.length / searchColumns),
    getScrollElement: searchGetScrollElement,
    estimateSize: searchEstimateSize,
    overscan: searchOverscan,
  });

  const searchVirtualItems = searchVirtualizer.getVirtualItems();

  const hasResults = hasSearched && results.length > 0;

  return (
    <div ref={contentRef} className="flex-1 min-w-0 custom-scrollbar overflow-y-auto"
      style={{
        paddingLeft: "24px",
        paddingRight: "24px",
        paddingTop: "10px",
      } as React.CSSProperties}
    >
      {/* Single backdrop-blur surface for ALL rows — per-row backdrop-filter is
          one of the most expensive paint operations in Chromium and multiplies
          by every visible row. One layer here gives the same glass look. */}
      <div style={{
        background: "transparent",
        minHeight: "200px",
        ...(hasResults ? {
          backdropFilter: `blur(${glass.blur}px)`,
          WebkitBackdropFilter: `blur(${glass.blur}px)`,
          borderRadius: 12,
        } : null),
      }}>
        {(hasSearched && results.length > 0) ? (
          isList ? (
            <div style={{ height: `${searchVirtualizer.getTotalSize()}px`, position: "relative" }}>
              {searchVirtualItems.map((virtualRow) => {
                const rowIndex = virtualRow.index;
                const start = rowIndex * searchColumns;
                const rowItems = results.slice(start, start + searchColumns);
                const link = rowItems[0];
                return (
                  <div key={link.id} data-index={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`,
                      height: `${searchRowHeight}px`,
                      boxSizing: "border-box",
                      background: searchCardBg,
                      border: `1px solid ${searchCardBorder}`,
                      boxShadow: searchCardShadow,
                      borderRadius: 12,
                      overflow: "hidden",
                    }}>
                    <LinkItem
                      link={link}
                      display={display}
                      glass={glass}
                      onRatingChange={onRatingChange}
                      onEdit={onEditLink}
                      onContextMenu={onLinkContextMenu}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ height: `${searchVirtualizer.getTotalSize()}px`, position: "relative" }}>
              {searchVirtualItems.map((virtualRow) => {
                const rowIndex = virtualRow.index;
                const start = rowIndex * searchColumns;
                const rowItems = results.slice(start, start + searchColumns);
                return (
                  <div key={rowIndex} data-index={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, height: `${searchRowHeight + searchGAP}px`, display: "grid", gridTemplateColumns: `repeat(${searchColumns}, 1fr)`, gap: `${searchGAP}px`, padding: `0 12px ${searchGAP}px`, boxSizing: "border-box", contain: "layout style paint" }}>
                    {rowItems.map(link => (
                      <div key={link.id}
                        style={{
                          height: "100%",
                          boxSizing: "border-box",
                          background: searchCardBg,
                          border: `1px solid ${searchCardBorder}`,
                          boxShadow: searchCardShadow,
                          borderRadius: 12,
                          overflow: "hidden",
                          padding: "3px",
                        }}>
                        <LinkItem
                          link={link}
                          display={display}
                          glass={glass}
                          onRatingChange={onRatingChange}
                          onEdit={onEditLink}
                          onContextMenu={onLinkContextMenu}
                        />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )
        ) : hasSearched ? (
          <div className="flex flex-col items-center justify-center py-20" key="no-results">
            <InboxIcon className="w-12 h-12 mb-3" style={{ color: glass.isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.15)" }} />
            <p className="text-[14px] font-medium" style={{ color: glass.textMuted }}>
              {textQuery ? "No matches found" : "All your links will appear here"}
            </p>
            {!textQuery && (
              <p className="text-[12px] mt-1" style={{ color: glass.isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)" }}>
                Start searching to find your links
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
});
