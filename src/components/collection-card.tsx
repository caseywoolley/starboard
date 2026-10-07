"use client";

import { memo, useRef, useState, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DisplaySettings, FilterRules } from "@/types";
import { getSize } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";
import { LinkItem, getLinkItemHeight, SIZE_SCALES } from "@/components/link-item";

type CollectionData = {
  id: string;
  name: string;
  filterRules?: FilterRules;
  displaySettings: DisplaySettings;
};

const noopRating = () => {};

export const CollectionCard = memo(function CollectionCard({
  collection,
  onEdit,
  onDelete,
  glass,
  glassTheme = "dark",
  glassOpacity = 75,
  glassBlur = 20,
  glassShadow = 30,
  links = [],
  totalCount: totalCountProp,
  linksReady = true,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
}: {
  collection: CollectionData;
  onEdit: (id: string) => void;
  onDelete?: (id: string) => void;
  glass?: GlassTheme;
  glassTheme?: "dark" | "light";
  glassOpacity?: number;
  glassBlur?: number;
  glassShadow?: number;
  links?: any[];
  totalCount?: number;
  linksReady?: boolean;
  onRatingChange?: (linkId: string, rating: number) => void;
  onEditLink?: (linkId: string) => void;
  onLinkContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  const previewLinks = links;
  const totalCount = totalCountProp ?? links.length;

  const ds = collection.displaySettings;
  const isList = ds.viewMode === "list";

  // Prefer the global centralized glass theme when provided.
  // This makes light/dark + opacity + blur + shadow consistent everywhere.
  const isLight = glass ? glass.isLight : (glassTheme === "light");
  const opacityPct = glass ? glass.opacity : (glassOpacity / 100);
  const shadowPct = glass ? (glass.shadowValue ?? glassShadow / 100) : (glassShadow / 100);
  const blurValue = glass ? glass.blur : glassBlur;

  // Use pre-computed colors from the global theme when available
  const cardBg = glass ? glass.cardBg : (isLight ? `rgba(255, 255, 255, ${opacityPct * 0.9})` : `rgba(11, 14, 20, ${opacityPct})`);
  const cardBorder = glass ? glass.cardBorder : (isLight ? `rgba(0, 0, 0, ${Math.min(0.15, opacityPct * 0.2)})` : `rgba(255, 255, 255, ${Math.min(0.1, opacityPct * 0.13)})`);
  const cardShadow = glass ? glass.cardShadow : (isLight
    ? `0 4px 16px rgba(0, 0, 0, ${shadowPct * 0.3}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.6})`
    : `0 4px 16px rgba(0, 0, 0, ${shadowPct}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.05})`);
  const cardText = glass ? glass.text : (isLight ? "#1a1a2e" : "#fff");
  const cardContentBg = glass ? glass.cardContentBg : (isLight ? `rgba(0,0,0,${opacityPct * 0.04})` : `rgba(255,255,255,${opacityPct * 0.04})`);

  const displayTotal = totalCount;

  const sizeKey = getSize(ds);
  const scale = SIZE_SCALES[sizeKey];

  // Virtual scroll setup
  const scrollRef = useRef<HTMLDivElement>(null);
  const [contentWidth, setContentWidth] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Ignore 0-width reports from hidden containers (display:none during
    // view switching) — keeps column count stable while not visible.
    const updateWidth = () => { if (el.clientWidth > 0) setContentWidth(el.clientWidth); };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const gap = isList ? 0 : 2;
  const padding = isList ? 0 : 12;

  const minCardWidth = (ds.showTitle || ds.showDescription || ds.showRating) ? 160 : scale.favicon + 24;
  const columns = isList ? 1 : Math.max(1, Math.floor((contentWidth - padding * 2 + gap) / (minCardWidth + gap)));

  const rowHeight = getLinkItemHeight(ds);

  const virtualizer = useVirtualizer({
    count: Math.max(1, Math.ceil(previewLinks.length / columns)),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight + (gap || 0),
    overscan: 2,
  });

  const virtualItems = virtualizer.getVirtualItems();

  const shimmerGradient = isLight
    ? "linear-gradient(90deg, rgba(0,0,0,0.04) 25%, rgba(0,0,0,0.1) 50%, rgba(0,0,0,0.04) 75%)"
    : "linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.03) 75%)";

  function SkeletonRows() {
    const skeletonCount = isList ? 6 : 4;
    return (
      <div className="flex-1 overflow-hidden">
        {Array.from({ length: skeletonCount }).map((_, i) => (
          isList ? (
              <div key={i} className="flex items-center gap-2 px-3 py-1.5" style={{ borderBottom: `1px solid ${glass!.dividerColor}` }}>
                <div className="rounded-sm animate-shimmer" style={{ width: `${scale.favicon}px`, height: `${scale.favicon}px`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              <div className="flex-1 space-y-1">
                <div className="animate-shimmer h-3 rounded" style={{ width: `${60 + Math.random() * 30}%`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
                <div className="animate-shimmer h-2 rounded" style={{ width: `${40 + Math.random() * 20}%`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              </div>
            </div>
          ) : (
            <div key={i} className="p-2">
              <div className="flex items-center gap-1.5 p-2 rounded-lg" style={{ background: glass!.cardItemBg, border: `1px solid ${glass!.cardItemBorder}` }}>
                <div className="rounded-sm animate-shimmer" style={{ width: `${scale.favicon}px`, height: `${scale.favicon}px`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
                <div className="animate-shimmer h-3 rounded flex-1" style={{ backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              </div>
            </div>
          )
        ))}
      </div>
    );
  }

  return (
    <div className="glass rounded-2xl overflow-hidden flex flex-col h-full" style={{ background: cardBg, borderColor: cardBorder, boxShadow: cardShadow, backdropFilter: `blur(${blurValue}px)`, WebkitBackdropFilter: `blur(${blurValue}px)` }}>
      <div
        className="collection-drag-handle flex items-center justify-between px-4 py-3"
        title="Drag to move · double-click to edit"
        onDoubleClick={() => onEdit(collection.id)}
        style={{ borderBottom: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`, cursor: "grab" }}>
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[13px] font-semibold truncate" style={{ color: cardText, textShadow: isLight ? "none" : "0 1px 3px rgba(0,0,0,0.5)" }}>
            {collection.name}
          </h3>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0" style={{
            background: isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)",
            color: isLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.6)",
            border: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`,
          }}>
            {displayTotal}
          </span>
        </div>
        <button
          type="button"
          title="Edit card filters"
          aria-label={`Edit card ${collection.name}`}
          data-testid="edit-card"
          onClick={(e) => { e.stopPropagation(); onEdit(collection.id); }}
          className="sb-hover-btn p-1 rounded-md transition-colors shrink-0 ml-auto"
          style={{
            "--hbg": "transparent",
            "--htext": isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)",
            "--hbg-hover": isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)",
            "--htext-hover": isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)",
          } as React.CSSProperties}
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l-.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l-.22.38a2 2 0 0 0 2.73.73l-.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l-.15.08a2 2 0 0 0 2.73-.73l-.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
        {onDelete && (
          <button
            type="button"
            title="Delete card"
            aria-label={`Delete card ${collection.name}`}
            onClick={(e) => {
              e.stopPropagation();
              if (window.confirm(`Delete "${collection.name}"? This cannot be undone.`)) {
                onDelete(collection.id);
              }
            }}
            className="sb-hover-btn p-1 rounded-md transition-colors shrink-0"
            style={{
              "--hbg": "transparent",
              "--htext": isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)",
              "--hbg-hover": isLight ? "rgba(255,80,80,0.12)" : "rgba(255,80,80,0.12)",
              "--htext-hover": isLight ? "rgba(255,80,80,0.8)" : "rgba(255,120,120,0.9)",
            } as React.CSSProperties}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto custom-scrollbar" style={{ background: cardContentBg }}>
        {!linksReady ? (
          <SkeletonRows />
        ) : previewLinks.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <span className="text-[12px]" style={{ color: isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.5)" }}>No matching links</span>
          </div>
        ) : (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
            {virtualItems.map((virtualRow) => {
              const rowIndex = virtualRow.index;
              const start = rowIndex * columns;
              const rowItems = previewLinks.slice(start, start + columns);
              const isLastRow = start + columns >= previewLinks.length;

              if (isList) {
                return (
                  <div key={rowIndex} data-index={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", height: `${rowHeight}px`, boxSizing: "border-box", overflow: "hidden", transform: `translateY(${virtualRow.start}px)` }}>
                    <LinkItem
                      link={rowItems[0]}
                      display={ds}
                      glass={glass!}
                      onRatingChange={onRatingChange ?? noopRating}
                      onEdit={onEditLink}
                      onContextMenu={onLinkContextMenu}
                    />
                  </div>
                );
              }

              return (
                <div key={rowIndex} data-index={rowIndex}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", height: `${rowHeight + (gap || 0)}px`, boxSizing: "border-box", transform: `translateY(${virtualRow.start}px)` }}>
                  <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: `${gap}px`, padding: `0 ${padding}px`, paddingBottom: isLastRow ? padding : 0, height: "100%", boxSizing: "border-box" }}>
                    {rowItems.map(link => (
                      <LinkItem
                        key={link.id}
                        link={link}
                        display={ds}
                        glass={glass!}
                        onRatingChange={onRatingChange ?? noopRating}
                        onEdit={onEditLink}
                        onContextMenu={onLinkContextMenu}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
