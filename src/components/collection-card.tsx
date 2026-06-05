"use client";

import { useRef, useState, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { FaviconImage } from "@/components/favicon";
import type { DisplaySettings, FilterRules } from "@/types";
import { getSize } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";

const CARD_FAV_SIZES = { sm: 16, md: 32, lg: 64 } as const;
const LIST_FAV_SIZES = { sm: 16, md: 32, lg: 64 } as const;

function stars(rating: number) {
  return "\u2605".repeat(Math.min(rating, 5)) + "\u2606".repeat(Math.max(0, 5 - rating));
}

type CollectionData = {
  id: string;
  name: string;
  filterRules?: FilterRules;
  displaySettings: DisplaySettings;
};

export function CollectionCard({
  collection,
  onEdit,
  glass,
  glassTheme = "dark",
  glassOpacity = 75,
  glassBlur = 20,
  glassShadow = 30,
  links = [],
  totalCount: totalCountProp,
  linksReady = true,
}: {
  collection: CollectionData;
  onEdit: (id: string) => void;
  glass?: GlassTheme;
  glassTheme?: "dark" | "light";
  glassOpacity?: number;
  glassBlur?: number;
  glassShadow?: number;
  links?: any[];
  totalCount?: number;
  linksReady?: boolean;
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

  // Use fully centralized item-level colors from the global glass theme when available.
  // Falls back to legacy computation only if no glass object is passed.
  const titleColor = glass ? glass.titleColor : (isLight ? "#1a1a2e" : "rgba(255,255,255,0.95)");
  const descColor = glass ? glass.descColor : (isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.4)");
  const metaColor = glass ? glass.metaColor : (isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.3)");
  const dividerColor = glass ? glass.dividerColor : (isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)");
  const hoverBg = glass ? glass.hoverBg : (isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)");
  const cardBgItem = glass ? glass.cardItemBg : (isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.15})`
    : `rgba(255, 255, 255, ${opacityPct * 0.04})`);
  const cardBorderItem = glass ? glass.cardItemBorder : (isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)");
  const cardHoverBg = glass ? glass.cardItemHoverBg : (isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.27})`
    : `rgba(255, 255, 255, ${opacityPct * 0.16})`);

  const listFavSize = LIST_FAV_SIZES[getSize(ds)];
  const cardFavSize = CARD_FAV_SIZES[getSize(ds)];

  // Virtual scroll setup
  const scrollRef = useRef<HTMLDivElement>(null);
  const [contentWidth, setContentWidth] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateWidth = () => setContentWidth(el.clientWidth);
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const gap = isList ? 0 : 2;
  const padding = isList ? 0 : 12;

  const minCardWidth = (ds.showTitle || ds.showDescription || ds.showRating) ? 160 : cardFavSize + 24;
  const columns = isList ? 1 : Math.max(1, Math.floor((contentWidth - padding * 2 + gap) / (minCardWidth + gap)));

  const baseH = 16 + cardFavSize;
  const titleH = ds.showTitle ? 20 : 0;
  const descH = ds.showDescription ? 20 : 0;
  const metaH = (ds.showRating || ds.showVisitCount) ? 18 : 0;
  const rowHeight = isList ? 44 : baseH + titleH + descH + metaH;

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
            <div key={i} className="flex items-center gap-2 px-3 py-1.5" style={{ borderBottom: `1px solid ${dividerColor}` }}>
              <div className="rounded-sm animate-shimmer" style={{ width: `${listFavSize}px`, height: `${listFavSize}px`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              <div className="flex-1 space-y-1">
                <div className="animate-shimmer h-3 rounded" style={{ width: `${60 + Math.random() * 30}%`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
                <div className="animate-shimmer h-2 rounded" style={{ width: `${40 + Math.random() * 20}%`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              </div>
            </div>
          ) : (
            <div key={i} className="p-2">
              <div className="flex items-center gap-1.5 p-2 rounded-lg" style={{ background: cardBgItem, border: `1px solid ${cardBorderItem}` }}>
                <div className="rounded-sm animate-shimmer" style={{ width: `${cardFavSize}px`, height: `${cardFavSize}px`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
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
      <div className="collection-drag-handle flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`, cursor: "grab" }}>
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
          onClick={(e) => { e.stopPropagation(); onEdit(collection.id); }}
          className="p-1 rounded-md transition-colors shrink-0"
          style={{ color: isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)" }}
          onMouseEnter={(e) => { e.currentTarget.style.color = isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)"; e.currentTarget.style.background = isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)"; e.currentTarget.style.background = "transparent"; }}
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l-.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l-.22.38a2 2 0 0 0 2.73.73l-.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l-.15.08a2 2 0 0 0 2.73-.73l-.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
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
                  <div key={rowIndex} data-index={rowIndex} ref={virtualizer.measureElement}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}>
                    <a href={rowItems[0].url} target="_blank" rel="noopener noreferrer"
                       className="flex items-center gap-2 px-3 py-1.5 hover:bg-white/5 transition-colors group"
                       style={{ borderBottom: `1px solid ${dividerColor}` }}>
                      {ds.showFavicon && (
                        <FaviconImage url={rowItems[0].url} size={listFavSize}
                             className="rounded-sm" />
                      )}
                      <div className="flex-1 min-w-0">
                        {ds.showTitle && <span className="text-[12px] font-medium truncate block" style={{ color: titleColor }}>{rowItems[0].title}</span>}
                        {ds.showDescription && rowItems[0].description && <span className="text-[10px] truncate block" style={{ color: descColor }}>{rowItems[0].description}</span>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {ds.showRating && <span className="text-[10px]" style={{ color: "#fbbf24" }}>{stars(rowItems[0].rating)}</span>}
                        {ds.showSource && <span className="text-[9px] uppercase font-medium" style={{ color: metaColor }}>{rowItems[0].source.replace("import_", "")}</span>}
                        {ds.showVisitCount && rowItems[0].visitCount > 0 && <span className="text-[10px]" style={{ color: metaColor }}>{rowItems[0].visitCount}v</span>}
                        {ds.showDates && <span className="text-[10px]" style={{ color: metaColor }}>
                          {rowItems[0].capturedAt ? new Date(rowItems[0].capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                        </span>}
                      </div>
                    </a>
                  </div>
                );
              }

              return (
                <div key={rowIndex} data-index={rowIndex} ref={virtualizer.measureElement}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}>
                  <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: `${gap}px`, padding: `0 ${padding}px`, paddingBottom: isLastRow ? padding : 0 }}>
                    {rowItems.map(link => (
                      <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer"
                         className="p-2 rounded-lg transition-colors min-w-0"
                         style={{ background: cardBgItem, border: `1px solid ${cardBorderItem}` }}
                         onMouseEnter={(e) => { e.currentTarget.style.background = cardHoverBg; }}
                         onMouseLeave={(e) => { e.currentTarget.style.background = cardBgItem; }}>
                        <div className="flex items-center gap-1.5" style={{ justifyContent: ds.showTitle ? "start" : "center" }}>
                          {ds.showFavicon && (
                            <FaviconImage url={link.url} size={cardFavSize}
                                 className="rounded-sm" />
                          )}
                          {ds.showTitle && <span className="text-[11px] font-medium truncate" style={{ color: titleColor }}>{link.title}</span>}
                        </div>
                        {ds.showDescription && link.description && <p className="text-[10px] line-clamp-2" style={{ color: descColor }}>{link.description}</p>}
                        <div className="flex items-center gap-2 mt-1">
                          {ds.showRating && <span className="text-[9px]" style={{ color: "#fbbf24" }}>{stars(link.rating)}</span>}
                          {ds.showVisitCount && link.visitCount > 0 && <span className="text-[9px]" style={{ color: metaColor }}>{link.visitCount}v</span>}
                        </div>
                      </a>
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
}
