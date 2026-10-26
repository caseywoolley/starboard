"use client";

import { memo, useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import type { DisplaySettings, FilterRules } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";
import { LinkFlow } from "@/components/link-flow";
import { CleanLinkGrid } from "@/components/clean-link-grid";
import { layoutFromDisplay } from "@/lib/link-layout";
import { cardViewportHeight } from "@/lib/card-fit";
import {
  CARD_HEADER_HEIGHT,
  cardLinkPadding,
  DEFAULT_DENSITY,
  linkGap,
  normalizeDensity,
  type Density,
} from "@/lib/grid-unit";
import { OmnibarDisplayControls, CompactDisplayMenu } from "@/components/omnibar/omnibar-display-controls";
import { ConfirmDialog } from "@/components/confirm-dialog";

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
  onDisplayChange,
  onDuplicate,
  onRename,
  onSnapToFit,
  cleanView = false,
  density = DEFAULT_DENSITY,
}: {
  onDisplayChange?: (id: string, setting: "viewMode" | "size", value: string) => void;
  onDuplicate?: (id: string) => void;
  /** Commits a renamed collection (double-click on the title). */
  onRename?: (id: string, name: string) => void;
  /** Grows this card once so every link is visible without moving its neighbours. */
  onSnapToFit?: (id: string) => void;
  /** Link-first presentation: hidden headers and large favicon tiles. */
  cleanView?: boolean;
  /** Spacing density (5 steps, 2 = balanced). */
  density?: Density;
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
  const densityLevel = normalizeDensity(density);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const closeConfirm = useCallback(() => setConfirmDelete(false), []);
  const totalCount = totalCountProp ?? links.length;
  const [isRenaming, setIsRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(collection.name);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const renameCommittedRef = useRef(false);
  useEffect(() => {
    if (isRenaming) {
      setNameDraft(collection.name);
      renameCommittedRef.current = false;
      setTimeout(() => nameInputRef.current?.select(), 0);
    }
  }, [isRenaming, collection.name]);

  const commitRename = useCallback(() => {
    if (renameCommittedRef.current) return;
    renameCommittedRef.current = true;
    const next = nameDraft.trim();
    if (next && next !== collection.name) onRename?.(collection.id, next);
    setIsRenaming(false);
  }, [collection.id, collection.name, nameDraft, onRename]);

  const ds = collection.displaySettings;
  const isList = useMemo(() => layoutFromDisplay(ds).flow === "rows", [ds]);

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

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const getScrollElement = useCallback(() => scrollRef.current, []);
  const [contentWidth, setContentWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);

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

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    // The available box is the card minus its header; its height is a whole
    // multiple of the grid unit only after snapping, so measure it directly.
    const update = () => { if (el.clientHeight > 0) setContentHeight(el.clientHeight); };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const gap = isList ? 0 : linkGap(densityLevel);
  const padding = isList ? 0 : cardLinkPadding(densityLevel);
  const flowWidth = Math.max(0, contentWidth - padding * 2);
  const layout = useMemo(
    () => layoutFromDisplay(ds, { width: flowWidth || undefined, gap, density: densityLevel }),
    [ds, flowWidth, gap, densityLevel],
  );
  const leadSize = layout.lead?.size ?? 16;

  // Clip the card viewport to the last fully rendered row. Rows in tile grids
  // are content-sized and can differ in height, so compute nothing: measure the
  // real DOM items and stop at the last one whose bottom still fits.
  const [linkViewportHeight, setLinkViewportHeight] = useState(0);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const container = contentRef.current;

    const measure = () => {
      const available = container?.clientHeight ?? 0;
      if (available <= 0) return;
      if (cleanView) {
        setLinkViewportHeight((prev) => (prev === available ? prev : available));
        return;
      }
      if (layout.flow === "columns") {
        setLinkViewportHeight((prev) => (prev === available ? prev : available));
        return;
      }
      const scrollerRect = scroller.getBoundingClientRect();
      // Origin of the scroll content (scrollTop shifts the visible rect).
      const originTop = scrollerRect.top - scroller.scrollTop;
      const items = [...scroller.querySelectorAll<HTMLElement>("[data-link-item]")];
      let lastBottom = 0;
      for (const item of items) {
        const rect = item.getBoundingClientRect();
        if (rect.height <= 0) continue;
        const bottom = rect.bottom - originTop;
        if (bottom <= available + 0.5 && bottom > lastBottom) lastBottom = bottom;
      }
      // Item positions already include the flow's leading padding; the trailing
      // gap belongs to the next row, so the last item's bottom is the cut line.
      // When every item already fits, keep the full box instead of clipping to
      // that line: the trailing virtualizer gap is not visible content.
      const next = cardViewportHeight({
        available,
        contentHeight: scroller.scrollHeight,
        lastVisibleBottom: lastBottom,
        allItemsRendered: items.length >= previewLinks.length,
      });
      setLinkViewportHeight((prev) => (Math.abs(prev - next) < 0.5 ? prev : next));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    if (container) ro.observe(container);
    scroller.querySelectorAll<HTMLElement>("[data-link-item]").forEach((item) => ro.observe(item));
    return () => ro.disconnect();
  }, [layout, previewLinks.length, contentHeight, contentWidth, densityLevel, isList, cleanView]);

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
                <div className="rounded-sm animate-shimmer" style={{ width: `${leadSize}px`, height: `${leadSize}px`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              <div className="flex-1 space-y-1">
                <div className="animate-shimmer h-3 rounded" style={{ width: `${60 + Math.random() * 30}%`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
                <div className="animate-shimmer h-2 rounded" style={{ width: `${40 + Math.random() * 20}%`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              </div>
            </div>
          ) : (
            <div key={i} className="p-2">
              <div className="flex items-center gap-1.5 p-2 rounded-lg" style={{ background: glass!.cardItemBg, border: `1px solid ${glass!.cardItemBorder}` }}>
                <div className="rounded-sm animate-shimmer" style={{ width: `${leadSize}px`, height: `${leadSize}px`, backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
                <div className="animate-shimmer h-3 rounded flex-1" style={{ backgroundImage: shimmerGradient, backgroundSize: "200% 100%" }} />
              </div>
            </div>
          )
        ))}
      </div>
    );
  }

  return (
    <div
      data-collection-id={collection.id}
      className={`collection-card glass rounded-2xl overflow-hidden flex flex-col h-full${cleanView ? " sb-clean-card" : ""}`}
      style={{
        background: cleanView ? "transparent" : cardBg,
        borderColor: cleanView ? "transparent" : cardBorder,
        boxShadow: cleanView ? "none" : cardShadow,
        backdropFilter: cleanView ? "none" : `blur(${blurValue}px)`,
        WebkitBackdropFilter: cleanView ? "none" : `blur(${blurValue}px)`,
      }}
    >
      <div
        data-testid="card-header"
        className={`@container collection-drag-handle flex items-center justify-between gap-1 px-4 py-2.5${cleanView ? " sb-clean-card-header" : ""}`}
          title="Drag to move (drop on a dashboard tab to move it there) · double-click to rename"
        onDoubleClick={() => setIsRenaming(true)}
        style={{
          height: CARD_HEADER_HEIGHT,
          boxSizing: "border-box",
          borderBottom: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`,
          cursor: "grab",
          ...(cleanView ? {
            position: "absolute" as const,
            top: 0,
            left: 0,
            right: 0,
            zIndex: 20,
            borderRadius: "16px 16px 0 0",
            background: isLight ? "rgba(255,255,255,0.92)" : "rgba(11,14,20,0.9)",
            backdropFilter: `blur(${blurValue}px)`,
            WebkitBackdropFilter: `blur(${blurValue}px)`,
          } : null),
        }}>
        <div className="flex items-center gap-2 min-w-0">
          {isRenaming ? (
            <input
              ref={nameInputRef}
              aria-label="Collection name"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                  commitRename();
                } else if (e.key === "Escape") {
                  setIsRenaming(false);
                }
              }}
              onBlur={commitRename}
              className="collection-no-drag text-[13px] font-semibold bg-transparent outline-none"
              style={{ color: cardText }}
            />
          ) : (
            <h3 className="text-[13px] font-semibold truncate" style={{ color: cardText, textShadow: isLight ? "none" : "0 1px 3px rgba(0,0,0,0.5)" }}>
              {collection.name}
            </h3>
          )}
          <button
            type="button"
            title="Search / edit collection"
            aria-label={`Search/edit collection ${collection.name}`}
            data-testid="edit-card"
            onClick={(e) => { e.stopPropagation(); onEdit(collection.id); }}
            onDoubleClick={(e) => e.stopPropagation()}
            className="collection-no-drag inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0"
            style={{
              background: isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.1)",
              color: isLight ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.6)",
              border: `1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.1)"}`,
            }}
          >
            <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            {displayTotal}
          </button>
        </div>
        {onDisplayChange && (
          <div
            className="collection-no-drag ml-auto flex items-center cursor-default shrink-0"
            onDoubleClick={(e) => e.stopPropagation()}
            data-testid="card-display-controls"
          >
            <div className="@max-[360px]:hidden">
              <OmnibarDisplayControls
                display={ds}
                onSet={(setting, value) => onDisplayChange(collection.id, setting, value)}
                isLight={isLight}
                testIdPrefix="card-"
              />
            </div>
            <CompactDisplayMenu
              display={ds}
              onSet={(setting, value) => onDisplayChange(collection.id, setting, value)}
              isLight={isLight}
              testIdPrefix="card-"
              className="hidden @max-[360px]:block"
            />
          </div>
        )}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          {onSnapToFit && (
            <button
              type="button"
              title="Snap to fit · grow this card so every link is visible"
              aria-label={`Snap to fit ${collection.name}`}
              data-testid="snap-to-fit"
              onClick={(e) => {
                e.stopPropagation();
                onSnapToFit(collection.id);
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className="collection-no-drag sb-hover-btn p-1 rounded-md transition-colors shrink-0"
              style={{
                "--hbg": "transparent",
                "--htext": isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)",
                "--hbg-hover": isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)",
                "--htext-hover": isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)",
              } as React.CSSProperties}
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
                <path d="M8 12h8M12 8v8" />
              </svg>
            </button>
          )}
          {onDuplicate && (
            <button
              type="button"
              title="Duplicate collection"
              aria-label={`Duplicate collection ${collection.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate(collection.id);
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className="collection-no-drag sb-hover-btn p-1 rounded-md transition-colors shrink-0"
              style={{
                "--hbg": "transparent",
                "--htext": isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)",
                "--hbg-hover": isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)",
                "--htext-hover": isLight ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)",
              } as React.CSSProperties}
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
              </svg>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              title="Delete collection"
              aria-label={`Delete collection ${collection.name}`}
              data-testid="delete-card"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDelete(true);
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className="collection-no-drag sb-hover-btn p-1 rounded-md transition-colors shrink-0"
              style={{
                "--hbg": "transparent",
                "--htext": isLight ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)",
                "--hbg-hover": "rgba(255,80,80,0.12)",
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
      </div>
      {onDelete && glass && (
        <ConfirmDialog
          open={confirmDelete}
          title="Delete collection?"
          message={<>&ldquo;{collection.name}&rdquo; will be removed from your dashboard. Your links are kept.</>}
          glass={glass}
          onCancel={closeConfirm}
          onConfirm={() => { setConfirmDelete(false); onDelete(collection.id); }}
        />
      )}

      <div ref={contentRef} className="flex-1 min-h-0 overflow-hidden" style={{ background: cleanView ? "transparent" : cardContentBg }}>
        {!linksReady ? (
          <SkeletonRows />
        ) : previewLinks.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <span className="text-[12px]" style={{ color: isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.5)" }}>No matching links</span>
          </div>
        ) : (
          <div
            ref={scrollRef}
            data-whole-rows="true"
            className="overflow-y-auto custom-scrollbar"
            style={{ height: linkViewportHeight > 0 ? linkViewportHeight : undefined }}
          >
            {cleanView ? (
              <CleanLinkGrid
                links={previewLinks}
                glass={glass!}
                onLinkContextMenu={onLinkContextMenu}
              />
            ) : (
              <LinkFlow
                links={previewLinks}
                layout={layout}
                glass={glass!}
                getScrollElement={getScrollElement}
                width={flowWidth}
                gap={gap}
                padding={padding}
                onRatingChange={onRatingChange ?? noopRating}
                onEditLink={onEditLink}
                onLinkContextMenu={onLinkContextMenu}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
});
