"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InboxIcon } from "@/components/icons";
import type { DisplaySettings } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";
import type { LinkRecord } from "@/lib/starboard-db";
import { LinkFlow } from "@/components/link-flow";
import { layoutFromDisplay } from "@/lib/link-layout";

/** Fade band (px) over which results dissolve while scrolling under the header. */
export const RESULTS_FADE = 32;
/** Gap between the bottom of the header and the first result, identical in every view. */
export const RESULTS_TOP_GAP = 32;

/**
 * Results are fully hidden until half a band below the header and fully opaque
 * half a band above the first result, so at rest nothing is faded and while
 * scrolling nothing ever touches the search bar.
 */
export function resultsFadeMask(topInset: number): string {
  const clear = topInset + RESULTS_TOP_GAP / 2 - RESULTS_FADE / 2;
  return `linear-gradient(to bottom, transparent 0, transparent ${clear}px, #000 ${clear + RESULTS_FADE}px, #000 100%)`;
}

export const DashboardResultsList = memo(function DashboardResultsList({
  results,
  hasSearched,
  textQuery,
  display,
  glass,
  topInset = 0,
  onRatingChange,
  onEditLink,
  onLinkContextMenu,
}: {
  results: LinkRecord[];
  hasSearched: boolean;
  textQuery: string;
  display: DisplaySettings;
  glass: GlassTheme;
  /** Space the header occupies above the list; results scroll under it and fade out. */
  topInset?: number;
  onRatingChange: (linkId: string, rating: number) => void;
  onEditLink: (linkId: string) => void;
  onLinkContextMenu: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const getScrollElement = useCallback(() => contentRef.current, []);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        // Ignore 0-width reports from hidden containers (display:none during view switching).
        if (entry.contentRect.width > 0) setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const base = useMemo(() => layoutFromDisplay(display), [display]);
  const isRows = base.flow === "rows";
  const gap = base.metrics.gap + 2;
  const sidePad = 24;
  const flowWidth = Math.max(0, containerWidth - sidePad * 2);
  const layout = useMemo(() => layoutFromDisplay(display, { width: flowWidth || undefined, gap }), [display, flowWidth, gap]);

  const itemPad = isRows ? 0 : 3;
  const itemStyle = useMemo<React.CSSProperties>(() => {
    const o = glass.opacity;
    return {
      height: "100%",
      boxSizing: "border-box",
      background: glass.isLight ? `rgba(255,255,255,${o * 0.9})` : `rgba(11,14,20,${o})`,
      border: `1px solid ${glass.isLight ? `rgba(0,0,0,${Math.min(0.15, o * 0.2)})` : `rgba(255,255,255,${Math.min(0.1, o * 0.13)})`}`,
      boxShadow: `0 4px 16px rgba(0,0,0,${glass.isLight ? glass.shadowValue * 0.3 : glass.shadowValue})`,
      borderRadius: 12,
      padding: itemPad,
    };
  }, [glass, itemPad]);

  const hasResults = hasSearched && results.length > 0;
  const mask = topInset > 0 ? resultsFadeMask(topInset) : undefined;

  return (
    <div
      ref={contentRef}
      data-testid="results-scroll"
      className="h-full min-w-0 custom-scrollbar overflow-y-auto"
      style={{ paddingTop: topInset + RESULTS_TOP_GAP - (isRows ? 0 : sidePad), maskImage: mask, WebkitMaskImage: mask, scrollPaddingTop: topInset }}
    >
      {hasResults ? (
        <div style={{ width: "100%" }}>
          <LinkFlow
            links={results}
            layout={layout}
            glass={glass}
            getScrollElement={getScrollElement}
            width={flowWidth}
            gap={gap}
            padding={sidePad}
            rowGap={gap}
            itemStyle={itemStyle}
            itemChrome={2 * itemPad + 2}
            onRatingChange={onRatingChange}
            onEditLink={onEditLink}
            onLinkContextMenu={onLinkContextMenu}
          />
        </div>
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
      <div style={{ height: 32 }} />
    </div>
  );
});
