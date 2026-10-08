"use client";

import { memo, useMemo, useSyncExternalStore } from "react";
import type { EnrichedLink, LinkRecord } from "@/lib/starboard-db";
import { enrichLink, getLinkVersion, recordVisit, subscribeLinkFacetChanges } from "@/lib/starboard-db";
import type { DisplaySettings } from "@/types";
import type { GlassTheme } from "@/lib/glass-theme";
import { StarRating } from "@/components/star-rating";
import { FaviconImage } from "@/components/favicon";
import { CHIP_GAP, chipWidth, layoutFromDisplay, rowColumns, type LinkLayout, type MetaField, type TextSlot } from "@/lib/link-layout";

type LinkItemProps = {
  /** Raw record — enrichment (rating/tags) happens per rendered item, so list
   *  memos never pay for enriching off-screen rows. */
  link: LinkRecord;
  layout: LinkLayout;
  glass: GlassTheme;
  onRatingChange: (linkId: string, rating: number) => void;
  onEdit?: (linkId: string) => void;
  onContextMenu?: (e: React.MouseEvent, linkId: string, linkUrl: string) => void;
  /** Render `link` as already enriched (rating/tags) — static previews only. */
  preEnriched?: boolean;
};

// ─── Content helpers ─────────────────────────────────────────────────────────

export function prettyUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
    return u.hostname.replace(/^www\./, "") + path;
  } catch {
    return url;
  }
}

export function formatShortDate(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.getFullYear() === now.getFullYear()
    ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }).replace(" ", " ’");
}

const SOURCE_LABELS: Record<string, string> = {
  manual: "Manual", api: "API", extension: "Extension",
  import_twitter: "Twitter", import_reddit: "Reddit", import_starmarks: "Starmarks",
};

function hue(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h % 360;
}

const FACT_LABEL: Record<Exclude<MetaField, "rating">, string> = {
  added: "Added", visited: "Last visited", visits: "Visits", source: "Source",
};

function FactIcon({ field, size }: { field: Exclude<MetaField, "rating">; size: number }) {
  const common = { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, style: { flexShrink: 0, opacity: 0.8 } };
  switch (field) {
    case "added": return <svg {...common}><rect x="2.5" y="3.5" width="11" height="10" rx="2" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" /></svg>;
    case "visited": return <svg {...common}><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3l2 1.5" /></svg>;
    case "visits": return <svg {...common}><path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="1.8" /></svg>;
    case "source": return <svg {...common}><path d="M3 10.5v2h10v-2M8 2.5v7M5 6.5l3 3 3-3" /></svg>;
  }
}

function factText(field: Exclude<MetaField, "rating">, link: EnrichedLink): string {
  switch (field) {
    case "added": return formatShortDate(link.capturedAt);
    case "visited": return formatShortDate(link.lastVisitedAt);
    case "visits": return link.visitCount > 0 ? String(link.visitCount) : "—";
    case "source": return SOURCE_LABELS[link.source] ?? link.source;
  }
}

// ─── Slots ───────────────────────────────────────────────────────────────────

function textValue(slot: TextSlot, link: EnrichedLink): string {
  if (slot.field === "title") return link.title || prettyUrl(link.url);
  if (slot.field === "url") return prettyUrl(link.url);
  return link.description ?? "";
}

function TextSlotView({ slot, link, glass, align }: { slot: TextSlot; link: EnrichedLink; glass: GlassTheme; align: "start" | "center" }) {
  const value = textValue(slot, link);
  if (!value && !slot.reserve) return null;
  const color = slot.tone === "primary" ? glass.titleColor : slot.tone === "secondary" ? glass.descColor : glass.metaColor;
  const clamp: React.CSSProperties = slot.lines === 1
    ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
    : { display: "-webkit-box", WebkitLineClamp: slot.lines, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" };
  return (
    <div
      data-slot={slot.field}
      title={slot.field === "title" ? value : undefined}
      style={{
        ...clamp,
        fontSize: slot.fontSize,
        lineHeight: `${slot.lineHeight}px`,
        fontWeight: slot.weight,
        color,
        minWidth: 0,
        textAlign: align === "center" ? "center" : "left",
        ...(slot.reserve ? { height: slot.lineHeight * slot.lines, flexShrink: 0 } : null),
      }}
    >
      {value}
    </div>
  );
}

function Rating({ layout, link, onRatingChange }: { layout: LinkLayout; link: EnrichedLink; onRatingChange: LinkItemProps["onRatingChange"] }) {
  return (
    <div
      data-slot="rating"
      style={{ display: "inline-flex", alignItems: "center", height: layout.metrics.star, flexShrink: 0 }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <StarRating value={link.rating} size={layout.metrics.star} gap={layout.metrics.starGap} onChange={(v) => onRatingChange(link.id, v)} />
    </div>
  );
}

function Fact({ field, layout, link, glass, width }: { field: Exclude<MetaField, "rating">; layout: LinkLayout; link: EnrichedLink; glass: GlassTheme; width?: number }) {
  const { metaFont, metaLine } = layout.metrics;
  return (
    <span
      data-slot={field}
      title={FACT_LABEL[field]}
      style={{
        display: "inline-flex", alignItems: "center", gap: 3, fontSize: metaFont, lineHeight: `${metaLine}px`,
        color: glass.metaColor, whiteSpace: "nowrap", flexShrink: 0,
        ...(width ? { width, justifyContent: "flex-end" } : null),
      }}
    >
      <FactIcon field={field} size={metaFont + 1} />
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{factText(field, link)}</span>
    </span>
  );
}

/** One line of facts. Items that don't fit wrap onto a hidden second line, so
 *  facts drop whole from the end instead of being cut mid-word. */
function FactsLine({ height, gap, justify = "start", grow, children }: { height: number; gap: number; justify?: "start" | "center" | "end"; grow?: boolean; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex", flexWrap: "wrap", alignItems: "center", alignContent: "flex-start", columnGap: gap, rowGap: 0,
        height, overflow: "hidden", minWidth: 0, maxWidth: "100%",
        justifyContent: justify === "center" ? "center" : justify === "end" ? "flex-end" : "flex-start",
        ...(grow ? { flex: 1 } : null),
      }}
    >
      {children}
    </div>
  );
}

function Chips({ layout, link, glass, justify }: { layout: LinkLayout; link: EnrichedLink; glass: GlassTheme; justify: "start" | "center" }) {
  const chips = layout.chips!;
  const tags = link.tags.slice(0, chips.max);
  const extra = link.tags.length - tags.length;
  if (tags.length === 0) return null;
  const chip: React.CSSProperties = {
    fontSize: layout.metrics.chipFont, lineHeight: `${layout.metrics.chipLine - 2}px`, padding: "1px 6px", borderRadius: 999,
    color: glass.textSecondary, background: glass.isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)",
    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, flexShrink: 0,
    maxWidth: chips.wrap ? "100%" : chipWidth(layout.metrics.chipFont), boxSizing: "border-box",
  };
  return (
    <div
      data-slot="tags"
      style={{
        display: "flex", gap: CHIP_GAP, minWidth: 0, overflow: "hidden", alignItems: "center",
        flexWrap: chips.wrap ? "wrap" : "nowrap", justifyContent: justify === "center" ? "center" : "flex-start",
        ...(chips.wrap ? null : { height: layout.metrics.chipLine }),
      }}
    >
      {tags.map((t) => <span key={t} style={chip}>{t}</span>)}
      {extra > 0 && <span style={{ ...chip, flexShrink: 0 }}>+{extra}</span>}
    </div>
  );
}

function PencilIcon({ color }: { color: string }) {
  return (
    <svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="1.5" aria-hidden>
      <path d="M11.5 1.5l3 3L5 14H2v-3L11.5 1.5z" />
    </svg>
  );
}

function EditButton({ link, glass, onEdit, floating }: { link: EnrichedLink; glass: GlassTheme; onEdit?: (id: string) => void; floating: boolean }) {
  if (!onEdit) return floating ? null : <span />;
  return (
    <span
      role="button"
      aria-label={`Edit ${link.title}`}
      className="opacity-0 group-hover:opacity-100 transition-opacity"
      style={{
        cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", width: 18, height: 18, borderRadius: 4,
        ...(floating ? { position: "absolute", top: 3, right: 3, background: glass.cardItemBg } : null),
      }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(link.id); }}
    >
      <PencilIcon color={glass.metaColor} />
    </span>
  );
}

// ─── Item ────────────────────────────────────────────────────────────────────

type InnerProps = Omit<LinkItemProps, "link"> & { link: EnrichedLink };

function RowItem({ link, layout, glass, onRatingChange, onEdit }: InnerProps) {
  const { lead, text, meta, chips, metrics, kind } = layout;
  const { template, trailing } = rowColumns(layout);
  const colGap = metrics.gap + 4;
  const below = !trailing && kind === "text" && !!(meta || chips);
  const ratingW = metrics.columns.rating;
  const factFields = meta?.fields.filter((f): f is Exclude<MetaField, "rating"> => f !== "rating") ?? [];
  const hasRating = !!meta?.fields.includes("rating");
  const cell: React.CSSProperties = { display: "flex", alignItems: "center", minWidth: 0, overflow: "hidden" };

  const fieldCell = (f: MetaField, justify: "flex-start" | "flex-end") => (
    <div key={f} data-col={f} style={{ ...cell, justifyContent: justify }}>
      {f === "rating"
        ? <Rating layout={layout} link={link} onRatingChange={onRatingChange} />
        : <Fact field={f} layout={layout} link={link} glass={glass} />}
    </div>
  );
  const chipsCell = chips && (
    <div data-col="tags" style={cell}><Chips layout={layout} link={link} glass={glass} justify="start" /></div>
  );

  // Narrow rows put facts under the text, still on fixed columns so they align down the list.
  let belowLine: React.ReactNode = null;
  if (below) {
    const factCols = factFields.map((f) => `${metrics.columns[f]}px`);
    if (meta?.lines === 2) {
      belowLine = (
        <div style={{ display: "flex", flexDirection: "column", gap: Math.round(metrics.gap / 2), minWidth: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: [hasRating ? `${ratingW}px` : null, chips ? "minmax(0,1fr)" : null].filter(Boolean).join(" "), columnGap: colGap, alignItems: "center" }}>
            {hasRating && fieldCell("rating", "flex-start")}
            {chipsCell}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: factCols.join(" "), columnGap: colGap, alignItems: "center", height: metrics.metaLine, overflow: "hidden" }}>
            {factFields.map((f) => fieldCell(f, "flex-start"))}
          </div>
        </div>
      );
    } else {
      const cols = [hasRating ? `${ratingW}px` : null, ...factCols, chips ? "minmax(0,1fr)" : null].filter(Boolean);
      belowLine = (
        <div style={{ display: "grid", gridTemplateColumns: cols.join(" "), columnGap: colGap, alignItems: "center", minWidth: 0, overflow: "hidden" }}>
          {hasRating && fieldCell("rating", "flex-start")}
          {factFields.map((f) => fieldCell(f, "flex-start"))}
          {chipsCell}
        </div>
      );
    }
  }

  return (
    <div data-row-template={template.join(" ")} style={{ display: "grid", gridTemplateColumns: template.join(" "), alignItems: "center", columnGap: colGap, height: "100%", padding: `0 ${metrics.padH}px`, boxSizing: "border-box" }}>
      {lead && <FaviconImage url={link.url} size={lead.size} className="shrink-0" />}
      {kind === "text" ? (
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: below ? Math.round(metrics.gap / 2) : 0 }}>
          <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
            {text.map((t) => <TextSlotView key={t.field} slot={t} link={link} glass={glass} align="start" />)}
          </div>
          {belowLine}
        </div>
      ) : (
        <>
          {meta?.fields.map((f) => fieldCell(f, "flex-start"))}
          {chipsCell}
          <div />
        </>
      )}
      {trailing && chipsCell}
      {trailing && meta?.fields.map((f) => fieldCell(f, "flex-end"))}
      <EditButton link={link} glass={glass} onEdit={onEdit} floating={false} />
    </div>
  );
}

function TileItem({ link, layout, glass, onRatingChange, onEdit }: InnerProps) {
  const { lead, text, meta, chips, metrics, kind, align, flow } = layout;
  const facts = meta?.fields.filter((f): f is Exclude<MetaField, "rating"> => f !== "rating") ?? [];
  const factNodes = facts.map((f) => <Fact key={f} field={f} layout={layout} link={link} glass={glass} />);
  const hasRating = !!meta?.fields.includes("rating");
  const centered = align === "center";
  const leadNode = lead && <FaviconImage url={link.url} size={lead.size} className="shrink-0" />;
  const band = flow === "columns" && lead?.placement === "top";

  const textSlots = text.map((t, i) => {
    const node = <TextSlotView key={t.field} slot={t} link={link} glass={glass} align={align} />;
    if (i === 0 && lead?.placement === "inline") {
      return (
        <div key={t.field} style={{ display: "flex", alignItems: t.lines > 1 ? "flex-start" : "center", gap: metrics.gap + 2, minWidth: 0 }}>
          {leadNode}
          <div style={{ minWidth: 0, flex: 1 }}>{node}</div>
        </div>
      );
    }
    return node;
  });

  return (
    <div
      style={{
        display: "flex", flexDirection: "column", gap: metrics.gap, minWidth: 0,
        alignItems: centered ? "center" : "stretch",
        justifyContent: kind === "text" ? "flex-start" : "center",
        padding: `${metrics.padV}px ${metrics.padH}px`, boxSizing: "border-box", height: "100%",
      }}
    >
      {lead && lead.placement !== "inline" && (
        band ? (
          <div
            data-slot="band"
            style={{
              margin: `-${metrics.padV}px -${metrics.padH}px 0`, padding: `${metrics.padV + 4}px ${metrics.padH}px`,
              background: `linear-gradient(135deg, hsla(${hue(prettyUrl(link.url).split("/")[0])},70%,55%,0.28), hsla(${hue(prettyUrl(link.url).split("/")[0]) + 40},70%,45%,0.08))`,
              display: "flex", alignItems: "center",
            }}
          >
            {leadNode}
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: centered ? "center" : "flex-start", lineHeight: 0 }}>{leadNode}</div>
        )
      )}
      {textSlots}
      {kind === "text" && (meta || chips) && (
        chips?.wrap ? (
          <>
            {meta && (
              <div style={{ display: "flex", alignItems: "center", gap: metrics.gap + 2, minWidth: 0 }}>
                {hasRating && <Rating layout={layout} link={link} onRatingChange={onRatingChange} />}
                <FactsLine height={metrics.metaLine} gap={metrics.gap + 2} justify="end" grow>
                  {factNodes}
                </FactsLine>
              </div>
            )}
            <Chips layout={layout} link={link} glass={glass} justify="start" />
          </>
        ) : meta?.lines === 2 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: metrics.gap, marginTop: "auto", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: metrics.gap + 2, minWidth: 0, height: Math.max(hasRating ? metrics.star : 0, chips ? metrics.chipLine : 0) }}>
              {hasRating && <Rating layout={layout} link={link} onRatingChange={onRatingChange} />}
              {chips && <div style={{ minWidth: 0, flex: 1 }}><Chips layout={layout} link={link} glass={glass} justify="start" /></div>}
            </div>
            <FactsLine height={metrics.metaLine} gap={metrics.gap + 2}>{factNodes}</FactsLine>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: metrics.gap + 2, minWidth: 0, height: Math.max(metrics.chipLine, hasRating ? metrics.star : 0, facts.length ? metrics.metaLine : 0), marginTop: "auto" }}>
            {hasRating && <Rating layout={layout} link={link} onRatingChange={onRatingChange} />}
            {chips && <div style={{ minWidth: 0, flex: 1 }}><Chips layout={layout} link={link} glass={glass} justify="start" /></div>}
            {facts.length > 0 && (
              <div style={{ marginLeft: "auto", minWidth: 0, display: "flex" }}>
                <FactsLine height={metrics.metaLine} gap={metrics.gap + 2} justify="end">{factNodes}</FactsLine>
              </div>
            )}
          </div>
        )
      )}
      {kind !== "text" && (
        <>
          {hasRating && <Rating layout={layout} link={link} onRatingChange={onRatingChange} />}
          {facts.length > 0 && (
            <FactsLine height={metrics.metaLine} gap={metrics.gap + 2} justify="center">{factNodes}</FactsLine>
          )}
          {chips && <Chips layout={layout} link={link} glass={glass} justify="center" />}
        </>
      )}
      <EditButton link={link} glass={glass} onEdit={onEdit} floating />
    </div>
  );
}

export const LinkItem = memo(function LinkItem(props: LinkItemProps) {
  // Re-render only when THIS link's facets change (rating click, tag edit).
  const version = useSyncExternalStore(subscribeLinkFacetChanges, () => getLinkVersion(props.link.id), () => 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const link = useMemo(
    () => (props.preEnriched ? (props.link as EnrichedLink) : enrichLink(props.link)),
    [props.link, props.preEnriched, version],
  );
  const { layout, glass, onContextMenu } = props;
  const isRow = layout.flow === "rows";

  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      data-link-item
      data-kind={layout.kind}
      data-flow={layout.flow}
      data-align={layout.align}
      onContextMenu={onContextMenu ? (e) => { e.preventDefault(); onContextMenu(e, link.id, link.url); } : undefined}
      onClick={props.preEnriched ? undefined : () => recordVisit(link.id)}
      onAuxClick={props.preEnriched ? undefined : (e) => { if (e.button === 1) recordVisit(link.id); }}
      className={`group block min-w-0 relative transition-colors ${isRow ? "" : "sb-card-item rounded-lg"}`}
      style={{
        height: layout.height ?? undefined,
        boxSizing: "border-box",
        overflow: "hidden",
        textDecoration: "none",
        color: "inherit",
        ...(isRow
          ? { borderBottom: `1px solid ${glass.dividerColor}` }
          : { "--hbg": glass.cardItemBg, "--hbg-hover": glass.cardItemHoverBg, border: `1px solid ${glass.cardItemBorder}` }),
      } as React.CSSProperties}
    >
      {isRow ? <RowItem {...props} link={link} /> : <TileItem {...props} link={link} />}
    </a>
  );
});

export function getLinkItemHeight(display: DisplaySettings): number {
  return layoutFromDisplay(display).height ?? 0;
}
