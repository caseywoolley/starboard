"use client";

import { useRef, useState, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { DisplaySettings, FilterRules } from "@/types";

const FAVICON_SIZES = { sm: 32, md: 48, lg: 64 } as const;
const CARD_FAV_SIZES = { sm: 18, md: 24, lg: 32 } as const;
const LIST_FAV_SIZES = { sm: 20, md: 28, lg: 36 } as const;

function getFaviconUrl(url: string, size: number = 32): string {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=${size}`;
  } catch {
    return "";
  }
}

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
  glassTheme = "dark",
  glassOpacity = 75,
  glassBlur = 20,
  glassShadow = 30,
  links = [],
  totalCount: totalCountProp,
}: {
  collection: CollectionData;
  onEdit: (id: string) => void;
  glassTheme?: "dark" | "light";
  glassOpacity?: number;
  glassBlur?: number;
  glassShadow?: number;
  links?: any[];
  totalCount?: number;
}) {
  const previewLinks = links;
  const totalCount = totalCountProp ?? links.length;

  const ds = collection.displaySettings;
  const isList = ds.viewMode === "list";
  const isIcons = ds.showFavicon && !ds.showTitle && !ds.showDescription && !ds.showVisitCount && !ds.showDates && !ds.showSource;
  const isMasonry = ds.viewMode === "masonry";
  const opacityPct = glassOpacity / 100;
  const shadowPct = glassShadow / 100;
  const isLight = glassTheme === "light";
  const cardBg = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.9})`
    : `rgba(11, 14, 20, ${opacityPct})`;
  const cardBorder = isLight
    ? `rgba(0, 0, 0, ${Math.min(0.15, opacityPct * 0.2)})`
    : `rgba(255, 255, 255, ${Math.min(0.1, opacityPct * 0.13)})`;
  const cardShadow = isLight
    ? `0 4px 16px rgba(0, 0, 0, ${shadowPct * 0.3}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.6})`
    : `0 4px 16px rgba(0, 0, 0, ${shadowPct}), inset 0 1px 0 rgba(255, 255, 255, ${opacityPct * 0.05})`;
  const cardText = isLight ? "#1a1a2e" : "#fff";
  const cardContentBg = isLight ? `rgba(0,0,0,${opacityPct * 0.04})` : `rgba(255,255,255,${opacityPct * 0.04})`;

  const displayTotal = totalCount;

  const titleColor = isLight ? "#1a1a2e" : "rgba(255,255,255,0.95)";
  const descColor = isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.4)";
  const metaColor = isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.3)";
  const dividerColor = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)";
  const hoverBg = isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)";
  const cardBgItem = isLight
    ? `rgba(255, 255, 255, ${opacityPct * 0.15})`
    : `rgba(255, 255, 255, ${opacityPct * 0.04})`;
  const cardBorderItem = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
  const cardHoverBg = isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)";

  const listFavSize = LIST_FAV_SIZES[ds.faviconSize ?? "sm"];
  const cardFavSize = CARD_FAV_SIZES[ds.faviconSize ?? "sm"];
  const iconSize = FAVICON_SIZES[ds.faviconSize ?? "sm"];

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

  const gap = isIcons ? 6 : 8;
  const padding = isIcons ? 12 : isList ? 0 : 12;

  const columns = isIcons
    ? Math.max(1, Math.floor((contentWidth - padding * 2) / (iconSize + gap)))
    : isList ? 1 : 2;

  const rowHeight = isIcons ? iconSize + 8 : isList ? 44 : 100;

  const virtualizer = useVirtualizer({
    count: Math.max(1, Math.ceil(previewLinks.length / columns)),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight + (gap || 0),
    overscan: 2,
  });

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div className="glass rounded-2xl overflow-hidden flex flex-col h-full" style={{ background: cardBg, borderColor: cardBorder, boxShadow: cardShadow, backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` }}>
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
        {previewLinks.length === 0 ? (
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

              if (isIcons) {
                return (
                  <div key={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`, display: "flex", gap: `${gap}px`, padding: `0 ${padding}px` }}>
                    {rowItems.map(link => (
                      <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer"
                         title={link.title}
                         className="flex items-center justify-center transition-transform hover:scale-110">
                        <img src={getFaviconUrl(link.url, iconSize)} alt=""
                             style={{ width: iconSize, height: iconSize }} className="rounded-lg shrink-0"
                             onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                      </a>
                    ))}
                  </div>
                );
              }

              if (isList) {
                return (
                  <div key={rowIndex}
                    style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}>
                    <a href={rowItems[0].url} target="_blank" rel="noopener noreferrer"
                       className="flex items-center gap-2 px-3 py-1.5 hover:bg-white/5 transition-colors group"
                       style={{ borderBottom: `1px solid ${dividerColor}` }}>
                      {ds.showFavicon && (
                        <img src={getFaviconUrl(rowItems[0].url, listFavSize)} alt=""
                             style={{ width: listFavSize, height: listFavSize, minWidth: listFavSize }} className="rounded-sm"
                             onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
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
                <div key={rowIndex}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}>
                  <div className="grid grid-cols-2 gap-2 p-3" style={{ paddingBottom: isLastRow ? 12 : 0 }}>
                    {rowItems.map(link => (
                      <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer"
                         className="p-2 rounded-lg transition-colors hover:bg-white/8"
                         style={{ background: cardBgItem, border: `1px solid ${cardBorderItem}` }}>
                        <div className="flex items-center gap-1.5 mb-1">
                          {ds.showFavicon && (
                            <img src={getFaviconUrl(link.url, cardFavSize)} alt=""
                                 style={{ width: cardFavSize, height: cardFavSize, minWidth: cardFavSize }} className="rounded-sm"
                                 onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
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
