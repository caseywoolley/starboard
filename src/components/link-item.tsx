"use client";

import { memo, useMemo, useSyncExternalStore } from "react";
import type { EnrichedLink, LinkRecord } from "@/lib/starboard-db";
import {
  enrichLink,
  getLinkVersion,
  subscribeLinkFacetChanges,
} from "@/lib/starboard-db";
import type { DisplaySettings } from "@/types";
import { getSize } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";
import { StarRating } from "@/components/star-rating";
import { FaviconImage } from "@/components/favicon";

// ─── Size Scales ─────────────────────────────────────────────────────────────

export const SIZE_SCALES = {
  sm: {
    favicon: 16, title: 11, desc: 9, meta: 9, tag: 8,
    star: 10, starGap: 1,
    listPadV: 5, listPadH: 10, gridPadV: 6, gridPadH: 8,
    gap: 4, faviconRadius: 3,
    ratingColMin: 56, visitsColMin: 44, dateColMin: 48,
  },
  md: {
    favicon: 32, title: 13, desc: 10, meta: 10, tag: 9,
    star: 14, starGap: 1,
    listPadV: 7, listPadH: 12, gridPadV: 8, gridPadH: 10,
    gap: 6, faviconRadius: 4,
    ratingColMin: 80, visitsColMin: 50, dateColMin: 52,
  },
  lg: {
    favicon: 64, title: 14, desc: 11, meta: 11, tag: 10,
    star: 18, starGap: 1.5,
    listPadV: 9, listPadH: 14, gridPadV: 10, gridPadH: 12,
    gap: 8, faviconRadius: 6,
    ratingColMin: 100, visitsColMin: 56, dateColMin: 56,
  },
} as const;

type Scale = (typeof SIZE_SCALES)[keyof typeof SIZE_SCALES];

// ─── Props ───────────────────────────────────────────────────────────────────

type LinkItemProps = {
  /** Raw link record — enrichment (rating/tags) happens lazily inside LinkItem,
   *  so list-level memos never pay for enriching off-screen rows. Already-enriched
   *  links are also accepted and re-enriched cheaply (O(1) map lookups). */
  link: LinkRecord;
  display: DisplaySettings;
  glass: GlassTheme;
  onRatingChange: (linkId: string, rating: number) => void;
  onEdit?: (linkId: string) => void;
  onContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
};

type InternalProps = Omit<LinkItemProps, "link"> & { link: EnrichedLink; scale: Scale };

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildGridTemplate(display: DisplaySettings, scale: Scale): string {
  const cols: string[] = [];
  if (display.showFavicon) cols.push(`${scale.favicon}px`);
  cols.push("1fr"); // title+desc column always present
  if (display.showRating) cols.push("auto");
  if (display.showVisitCount) cols.push("auto");
  if (display.showDates) cols.push("auto");
  cols.push("auto"); // edit icon column
  return cols.join(" ");
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

// Pencil edit icon – small inline SVG
function PencilIcon({ size = 12, color }: { size?: number; color: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
    >
      <path d="M11.5 1.5l3 3L5 14H2v-3L11.5 1.5z" />
    </svg>
  );
}

// ─── List Mode ───────────────────────────────────────────────────────────────

const LinkItemList = memo(function LinkItemList({
  link,
  display,
  glass,
  scale,
  onRatingChange,
  onEdit,
  onContextMenu,
}: InternalProps) {
  const gridCols = buildGridTemplate(display, scale);

  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      onContextMenu={
        onContextMenu
          ? (e) => {
              e.preventDefault();
              onContextMenu(e, link.id, link.url);
            }
          : undefined
      }
      className="group transition-colors"
      style={{
        display: "grid",
        gridTemplateColumns: gridCols,
        alignItems: "start",
        padding: `${scale.listPadV}px ${scale.listPadH}px`,
        gap: 8,
        borderBottom: `1px solid ${glass.dividerColor}`,
        textDecoration: "none",
        color: "inherit",
      }}
    >
      {/* Favicon */}
      {display.showFavicon && (
        <div style={{ marginTop: 1, lineHeight: 0 }}>
          <FaviconImage
            url={link.url}
            size={scale.favicon}
            className={`shrink-0`}
          />
        </div>
      )}

      {/* Title + description column */}
      <div style={{ minWidth: 0 }}>
        {display.showTitle && (
          <div
            style={{
              fontSize: scale.title,
              color: glass.titleColor,
              fontWeight: 500,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              lineHeight: 1.3,
            }}
          >
            {link.title}
          </div>
        )}
        {display.showDescription && link.description && (
          <div
            style={{
              fontSize: scale.desc,
              color: glass.descColor,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              marginTop: 1,
              lineHeight: 1.3,
            }}
          >
            {link.description}
          </div>
        )}
      </div>

      {/* Rating column */}
      {display.showRating && (
        <div
          style={{
            minWidth: scale.ratingColMin,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <StarRating
            value={link.rating}
            size={scale.star}
            gap={scale.starGap}
            onChange={(v) => onRatingChange(link.id, v)}
          />
        </div>
      )}

      {/* Visit count column */}
      {display.showVisitCount && (
        <div
          style={{
            fontSize: scale.meta,
            color: glass.metaColor,
            textAlign: "right",
            minWidth: scale.visitsColMin,
            whiteSpace: "nowrap",
            lineHeight: 1.3,
          }}
        >
          {link.visitCount > 0 ? `${link.visitCount} visits` : "\u2014"}
        </div>
      )}

      {/* Date column */}
      {display.showDates && (
        <div
          style={{
            fontSize: scale.meta,
            color: glass.metaColor,
            textAlign: "right",
            minWidth: scale.dateColMin,
            whiteSpace: "nowrap",
            lineHeight: 1.3,
          }}
        >
          {link.lastVisitedAt
            ? formatDate(link.lastVisitedAt)
            : link.capturedAt
              ? formatDate(link.capturedAt)
              : ""}
        </div>
      )}

      {/* Edit icon */}
      <div
        className="opacity-0 group-hover:opacity-100 transition-opacity"
        style={{
          width: 16,
          height: 16,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onEdit?.(link.id);
        }}
      >
        <PencilIcon size={12} color={glass.metaColor} />
      </div>
    </a>
  );
});

// ─── Grid / Card Mode ────────────────────────────────────────────────────────

const LinkItemCard = memo(function LinkItemCard({
  link,
  display,
  glass,
  scale,
  onRatingChange,
  onEdit,
  onContextMenu,
}: InternalProps) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      onContextMenu={
        onContextMenu
          ? (e) => {
              e.preventDefault();
              onContextMenu(e, link.id, link.url);
            }
          : undefined
      }
      className="sb-card-item group block rounded-lg transition-colors min-w-0 relative"
      style={{
        height: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
        padding: `${scale.gridPadV}px ${scale.gridPadH}px`,
        "--hbg": glass.cardItemBg,
        "--hbg-hover": glass.cardItemHoverBg,
        border: `1px solid ${glass.cardItemBorder}`,
        textDecoration: "none",
        color: "inherit",
      } as React.CSSProperties}
    >
      {/* Row 1: favicon + title */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
        {display.showFavicon && (
          <div style={{ flexShrink: 0, lineHeight: 0 }}>
            <FaviconImage
              url={link.url}
              size={scale.favicon}
              className="shrink-0"
            />
          </div>
        )}
        {display.showTitle && (
          <span
            style={{
              fontSize: scale.title,
              color: glass.titleColor,
              fontWeight: 500,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              flex: 1,
              minWidth: 0,
              lineHeight: 1.3,
            }}
          >
            {link.title}
          </span>
        )}
      </div>

      {/* Row 2: description */}
      {display.showDescription && link.description && (
        <p
          style={{
            fontSize: scale.desc,
            color: glass.descColor,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            marginTop: 4,
            marginBottom: 0,
            lineHeight: 1.4,
          }}
        >
          {link.description}
        </p>
      )}

      {/* Row 3: rating + tags + metadata */}
      {(display.showRating ||
        (display.showTags && link.tags.length > 0) ||
        display.showVisitCount ||
        display.showDates) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            flexWrap: "nowrap",
            overflow: "hidden",
            marginTop: 4,
            minWidth: 0,
          }}
        >
          {display.showRating && (
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <StarRating
                value={link.rating}
                size={scale.star}
                gap={scale.starGap}
                onChange={(v) => onRatingChange(link.id, v)}
              />
            </div>
          )}
          {display.showTags && link.tags.map((tag) => (
            <span
              key={tag}
              style={{
                fontSize: scale.tag,
                color: glass.textSecondary,
                background: glass.isLight
                  ? "rgba(0,0,0,0.06)"
                  : "rgba(255,255,255,0.08)",
                padding: "1px 5px",
                borderRadius: 3,
                lineHeight: 1.4,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                flexShrink: 1,
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              {tag}
            </span>
          ))}
          {(display.showVisitCount || display.showDates) && (
            <span
              style={{
                fontSize: scale.meta,
                color: glass.metaColor,
                marginLeft: "auto",
                whiteSpace: "nowrap",
              }}
            >
              {display.showVisitCount && link.visitCount > 0
                ? `${link.visitCount}v`
                : ""}
              {display.showVisitCount &&
              link.visitCount > 0 &&
              display.showDates
                ? " \u00b7 "
                : ""}
              {display.showDates && (link.lastVisitedAt || link.capturedAt)
                ? formatDate((link.lastVisitedAt || link.capturedAt)!)
                : ""}
            </span>
          )}
        </div>
      )}

      {/* Hover edit icon (absolute top-right) */}
      <div
        className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity"
        style={{
          cursor: "pointer",
          padding: 2,
          borderRadius: 4,
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onEdit?.(link.id);
        }}
      >
        <PencilIcon size={12} color={glass.metaColor} />
      </div>
    </a>
  );
});

// ─── Main Export ──────────────────────────────────────────────────────────────

export const LinkItem = memo(function LinkItem(props: LinkItemProps) {
  const sizeKey = getSize(props.display);
  const scale = SIZE_SCALES[sizeKey];
  const isList = props.display.viewMode === "list";

  // Per-link reactivity: re-render only when THIS link's facets change
  // (rating click, tag add/remove) — not when any other link changes.
  const version = useSyncExternalStore(
    subscribeLinkFacetChanges,
    () => getLinkVersion(props.link.id),
    () => 0,
  );

  const enriched = useMemo(
    () => enrichLink(props.link),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.link, version],
  );

  if (isList) return <LinkItemList {...props} link={enriched} scale={scale} />;
  return <LinkItemCard {...props} link={enriched} scale={scale} />;
});

// ─── Row Height Calculator (for virtualizer) ─────────────────────────────────

export function getLinkItemHeight(display: DisplaySettings): number {
  const sizeKey = getSize(display);
  const s = SIZE_SCALES[sizeKey];
  const isList = display.viewMode === "list";

  if (isList) {
    const titleH = display.showTitle ? s.title + 4 : 0;
    const descH = display.showDescription ? s.desc + 2 : 0;
    const contentH = Math.max(s.favicon, titleH + descH);
    return contentH + s.listPadV * 2;
  }

  // Grid / card mode
  const row1H = Math.max(
    display.showFavicon ? s.favicon : 0,
    display.showTitle ? s.title + 4 : 0,
  );
  const row2H = display.showDescription ? s.desc * 2 + 8 : 0;
  // Row 3 (rating / tags / meta) is a single non-wrapping line. Reserve its
  // height whenever any of those elements can render — including tags, which
  // were previously omitted and caused the row to overlap the next card.
  const row3H =
    display.showRating || display.showVisitCount || display.showDates || display.showTags
      ? Math.max(s.meta, display.showRating ? s.star : 0) + 12
      : 0;
  return row1H + row2H + row3H + s.gridPadV * 2 + 2; // +2 for border
}
