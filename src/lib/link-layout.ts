import type { DisplaySettings } from "@/types";
import { getSize } from "@/types";

/**
 * Link-item layout rules.
 *
 * Every link item — row, card or masonry, at every size, with any set of
 * visible fields — is laid out by `resolveLinkLayout`. There are no
 * per-combination special cases: the shape falls out of a few rules applied to
 * the *roles* of the visible fields.
 *
 * Roles
 *   lead   favicon (identity glyph)
 *   text   title, url, description (things you read, top to bottom)
 *   meta   rating, added, visited, visits, source (short facts)
 *   chips  tags
 *
 * Rules
 *   R1  An item always shows something: with nothing visible, the favicon shows.
 *   R2  Kind: any text field → "text"; else any meta/chip → "meta"; else "glyph".
 *   R3  Flow: glyph items have no reading line, so every view flows as a tile
 *       grid. Text items flow as rows / grid / masonry columns per the view.
 *       Meta items flow as rows in row view, otherwise as a tile grid (masonry
 *       varies heights by text, so without text it is a grid).
 *   R4  Alignment: text reads from the start edge. Meta and glyph tiles have no
 *       reading edge, so they center — except meta rows, which read as a line.
 *   R5  Lead placement: rows → inline column. Text tiles → inline beside the
 *       first text slot, or on top at large sizes (card lg, masonry md/lg).
 *       Meta/glyph tiles → stacked above, centered.
 *   R6  Meta placement, decided by the width the item really gets: text rows →
 *       fixed trailing columns (align across rows) while the title keeps its
 *       minimum width, otherwise one facts line below the text; meta rows →
 *       inline after the lead; text tiles → one footer line (rating + chips
 *       start, facts end), split in two when it doesn't fit; meta tiles →
 *       centered stack, with tiles at least as wide as their content.
 *   R7  Cards reserve their line budget so a grid row is even; masonry tiles
 *       size to content (bounded clamps), which is what makes masonry masonry.
 *   R8  Sizes scale every metric together (type, lead, padding, gaps, stars).
 */

export type LinkField =
  | "favicon"
  | "title"
  | "url"
  | "description"
  | "tags"
  | "rating"
  | "added"
  | "visited"
  | "visits"
  | "source";
export type TextField = "title" | "url" | "description";
export type MetaField = "rating" | "added" | "visited" | "visits" | "source";
export type LinkView = "row" | "card" | "masonry";
export type LinkSize = "sm" | "md" | "lg";
export type LayoutKind = "text" | "meta" | "glyph";
export type LayoutFlow = "rows" | "grid" | "columns";
export type MetaPlacement = "trailing" | "below" | "inline" | "footer" | "stack";

export const ALL_FIELDS: LinkField[] = [
  "favicon", "title", "url", "description", "tags", "rating", "added", "visited", "visits", "source",
];
const TEXT_ORDER: TextField[] = ["title", "url", "description"];
const META_ORDER: MetaField[] = ["rating", "added", "visited", "visits", "source"];

export type TextSlot = {
  field: TextField;
  /** Max lines (clamp). */
  lines: number;
  /** Cards reserve `lines` worth of height; masonry/rows size to content. */
  reserve: boolean;
  fontSize: number;
  lineHeight: number;
  weight: 400 | 500 | 600;
  tone: "primary" | "secondary" | "muted";
};

export type LinkLayout = {
  view: LinkView;
  size: LinkSize;
  fields: LinkField[];
  kind: LayoutKind;
  flow: LayoutFlow;
  align: "start" | "center";
  lead: { size: number; placement: "inline" | "top" | "stack" } | null;
  text: TextSlot[];
  /** `below` = a facts line under the text stack (rows too narrow for columns).
   *  `lines` = facts in a footer split onto two lines when one doesn't fit. */
  meta: { fields: MetaField[]; placement: MetaPlacement; lines: 1 | 2 } | null;
  chips: { placement: MetaPlacement; wrap: boolean; max: number } | null;
  metrics: {
    padV: number;
    padH: number;
    gap: number;
    metaFont: number;
    metaLine: number;
    chipFont: number;
    chipLine: number;
    star: number;
    starGap: number;
    /** Fixed trailing column widths in row view, so facts align down a list. */
    columns: Record<MetaField, number>;
  };
  /** Exact item height for virtualized flows; null when sized by content (masonry). */
  height: number | null;
  /** Minimum tile width (grid) or column width (masonry); row view fills width. */
  minWidth: number;
  /** Width the layout was resolved for (one row, tile or masonry column). */
  itemWidth: number;
};

export type LayoutOptions = {
  /** Inner width of the container the items flow in. Defaults assume a roomy list / minimum tiles. */
  width?: number;
  /** Gap between tiles in the container. */
  gap?: number;
};

const SCALE = {
  sm: { title: 12, body: 10, meta: 9, chip: 9, star: 15, starGap: 1.5, padV: 6, padH: 10, gap: 4, rowLead: 16, inlineLead: 16, topLead: 24, stackLead: 28, glyphLead: 24 },
  md: { title: 13, body: 11, meta: 10, chip: 9, star: 18, starGap: 2, padV: 8, padH: 12, gap: 6, rowLead: 20, inlineLead: 20, topLead: 32, stackLead: 36, glyphLead: 36 },
  lg: { title: 15, body: 12, meta: 11, chip: 10, star: 22, starGap: 2.5, padV: 10, padH: 14, gap: 8, rowLead: 28, inlineLead: 24, topLead: 40, stackLead: 48, glyphLead: 56 },
} as const;

/** Line budget per text slot: [row, card, masonry]. */
const LINES: Record<TextField, Record<LinkSize, [number, number, number]>> = {
  title: { sm: [1, 1, 2], md: [1, 2, 3], lg: [1, 2, 3] },
  url: { sm: [1, 1, 1], md: [1, 1, 1], lg: [1, 1, 1] },
  description: { sm: [1, 2, 4], md: [1, 2, 6], lg: [2, 3, 8] },
};

/** Minimum width the text column of a row keeps before facts move under it. */
const ROW_TEXT_MIN = { sm: 120, md: 150, lg: 180 } as const;
const FACT_CHARS: Record<Exclude<MetaField, "rating">, number> = { added: 6, visited: 6, visits: 3, source: 9 };

export function factWidth(field: Exclude<MetaField, "rating">, metaFont: number): number {
  return Math.ceil(metaFont + 4 + FACT_CHARS[field] * metaFont * 0.6);
}
/** Widest a tag chip renders (longer tags ellipsize); fit math budgets one per chip. */
export const chipWidth = (chipFont: number) => Math.ceil(chipFont * 6 + 14);
export const CHIP_GAP = 4;
export const plusChipWidth = (chipFont: number) => Math.ceil(chipFont * 2 + 12);
/** Fixed width of a row-view tags column holding `max` chips plus a "+N" chip. */
export const chipsColumnWidth = (chipFont: number, max: number) =>
  max * (chipWidth(chipFont) + CHIP_GAP) + plusChipWidth(chipFont);

/**
 * Row view lays every row on the same grid template, so each field sits in a
 * fixed-width column that lines up down the list for any set of shown fields.
 * Returns the template plus which column each slot lands in.
 */
export function rowColumns(layout: LinkLayout): { template: string[]; trailing: boolean } {
  const { lead, meta, chips, metrics, kind } = layout;
  const trailing = meta?.placement === "trailing" || chips?.placement === "trailing";
  const inline = kind !== "text";
  const cols: string[] = [];
  if (lead) cols.push(`${lead.size}px`);
  if (inline) {
    for (const f of meta?.fields ?? []) cols.push(`${metrics.columns[f]}px`);
    if (chips) cols.push(`${chipsColumnWidth(metrics.chipFont, chips.max)}px`);
    cols.push("minmax(0,1fr)");
  } else {
    cols.push("minmax(0,1fr)");
    if (trailing && chips) cols.push(`${chipsColumnWidth(metrics.chipFont, chips.max)}px`);
    if (trailing) for (const f of meta?.fields ?? []) cols.push(`${metrics.columns[f]}px`);
  }
  cols.push("18px");
  return { template: cols, trailing };
}

const MIN_WIDTH = {
  card: { sm: 150, md: 180, lg: 220 },
  masonry: { sm: 170, md: 210, lg: 250 },
} as const;

export const lineHeightOf = (fontSize: number) => Math.round(fontSize * 1.4);

/** Width of a 5-star rating widget (interactive adds a clear-to-zero zone). */
export function ratingWidth(star: number, gap: number, interactive = true): number {
  return 5 * star + 4 * gap + (interactive ? Math.max(6, star * 0.4) + gap : 0);
}

export function fieldsFromDisplay(display: DisplaySettings): LinkField[] {
  const f: LinkField[] = [];
  if (display.showFavicon) f.push("favicon");
  if (display.showTitle) f.push("title");
  if (display.showUrl) f.push("url");
  if (display.showDescription) f.push("description");
  if (display.showTags) f.push("tags");
  if (display.showRating) f.push("rating");
  if (display.showDates) f.push("added");
  if (display.showLastVisited) f.push("visited");
  if (display.showVisitCount) f.push("visits");
  if (display.showSource) f.push("source");
  return f;
}

export function viewFromDisplay(display: DisplaySettings): LinkView {
  if (display.viewMode === "list") return "row";
  if (display.viewMode === "masonry") return "masonry";
  return "card";
}

export function layoutFromDisplay(display: DisplaySettings, opts?: LayoutOptions): LinkLayout {
  return resolveLinkLayout(fieldsFromDisplay(display), viewFromDisplay(display), getSize(display), opts);
}

export function resolveLinkLayout(input: Iterable<LinkField>, view: LinkView, size: LinkSize, opts: LayoutOptions = {}): LinkLayout {
  const set = new Set(input);
  if (set.size === 0) set.add("favicon"); // R1
  const fields = ALL_FIELDS.filter((f) => set.has(f));
  const s = SCALE[size];

  const textFields = TEXT_ORDER.filter((f) => set.has(f));
  const metaFields = META_ORDER.filter((f) => set.has(f));
  const hasChips = set.has("tags");
  const hasLead = set.has("favicon");

  // R2
  const kind: LayoutKind = textFields.length > 0 ? "text" : metaFields.length > 0 || hasChips ? "meta" : "glyph";

  // R3
  const flow: LayoutFlow =
    kind === "glyph" ? "grid"
      : view === "row" ? "rows"
        : view === "masonry" && kind === "text" ? "columns"
          : "grid";

  // R4
  const align = kind === "text" || flow === "rows" ? "start" : "center";

  // R5
  let lead: LinkLayout["lead"] = null;
  if (hasLead) {
    if (kind === "glyph") lead = { size: s.glyphLead, placement: "stack" };
    else if (flow === "rows") lead = { size: s.rowLead, placement: "inline" };
    else if (kind === "meta") lead = { size: s.stackLead, placement: "stack" };
    else {
      const top = (view === "card" && size === "lg") || (view === "masonry" && size !== "sm");
      lead = top ? { size: s.topLead, placement: "top" } : { size: s.inlineLead, placement: "inline" };
    }
  }

  const col = flow === "rows" ? 0 : flow === "columns" ? 2 : 1;
  const text: TextSlot[] = textFields.map((field) => {
    const fontSize = field === "title" ? s.title : field === "url" ? s.meta : s.body;
    return {
      field,
      lines: LINES[field][size][col],
      reserve: flow === "grid",
      fontSize,
      lineHeight: lineHeightOf(fontSize),
      weight: field === "title" ? (size === "lg" && flow !== "rows" ? 600 : 500) : 400,
      tone: field === "title" ? "primary" : field === "url" ? "muted" : "secondary",
    };
  });

  const metaLine = lineHeightOf(s.meta);
  const chipLine = lineHeightOf(s.chip) + 2;
  const metrics: LinkLayout["metrics"] = {
    padV: s.padV,
    padH: s.padH,
    gap: s.gap,
    metaFont: s.meta,
    metaLine,
    chipFont: s.chip,
    chipLine,
    star: s.star,
    starGap: s.starGap,
    columns: {
      rating: Math.ceil(ratingWidth(s.star, s.starGap)),
      added: factWidth("added", s.meta),
      visited: factWidth("visited", s.meta),
      visits: factWidth("visits", s.meta),
      source: factWidth("source", s.meta),
    },
  };

  const layout: LinkLayout = {
    view, size, fields, kind, flow, align, lead, text, meta: null, chips: null, metrics,
    height: null,
    minWidth: 0,
    itemWidth: 0,
  };
  layout.minWidth = measureMinWidth(layout, metaFields, hasChips);

  // Item width: rows fill the container; tiles share it in as many columns as fit.
  const gapX = opts.gap ?? 6;
  if (flow === "rows") {
    layout.itemWidth = opts.width && opts.width > 0 ? opts.width : 640;
  } else if (opts.width && opts.width > 0) {
    const cols = Math.max(1, Math.floor((opts.width + gapX) / (layout.minWidth + gapX)));
    layout.itemWidth = Math.max(layout.minWidth, (opts.width - gapX * (cols - 1)) / cols);
  } else {
    layout.itemWidth = layout.minWidth;
  }

  // R6 — placement of facts and chips, decided by the space this item really has.
  const facts = metaFields.filter((f): f is Exclude<MetaField, "rating"> => f !== "rating");
  const hasRating = metaFields.includes("rating");
  const ratingW = hasRating ? metrics.columns.rating : 0;
  const factsW = facts.reduce((w, f) => w + metrics.columns[f], 0) + Math.max(0, facts.length - 1) * (s.gap + 2);
  const chipW = chipWidth(s.chip);
  // Room for N full chips plus a short "+N" chip, which always gets reserved.
  const plusW = plusChipWidth(s.chip);
  const fit = (room: number, max: number) =>
    Math.max(1, Math.min(max, Math.floor((room - plusW) / (chipW + CHIP_GAP))));

  let placement: MetaPlacement;
  let lines: 1 | 2 = 1;
  let chipMax = 3;
  if (flow === "rows") {
    const colGap = s.gap + 4;
    const avail = layout.itemWidth - s.padH * 2 - (lead ? lead.size + colGap : 0) - 18 - colGap;
    if (kind !== "text") {
      placement = "inline";
      const colsW = metaFields.reduce((w, f) => w + metrics.columns[f] + colGap, 0);
      chipMax = Math.max(1, Math.min(4, Math.floor((avail - colsW - plusW) / (chipW + CHIP_GAP))));
    } else {
      const trailingW = metaFields.reduce((w, f) => w + metrics.columns[f] + colGap, 0) + (hasChips ? chipsColumnWidth(s.chip, 2) + colGap : 0);
      placement = avail - trailingW >= ROW_TEXT_MIN[size] ? "trailing" : "below";
      if (placement === "trailing") {
        chipMax = 2;
      } else {
        const one = ratingW + factsW + (hasChips ? chipW : 0) + colGap * 2;
        lines = (hasRating || hasChips) && facts.length > 0 && one > avail ? 2 : 1;
        chipMax = fit(avail - ratingW - (lines === 1 ? factsW : 0) - colGap * 2, 4);
      }
    }
  } else if (kind === "text") {
    placement = "footer";
    const inner = layout.itemWidth - s.padH * 2;
    const one = ratingW + factsW + (hasChips ? chipW : 0) + (s.gap + 2) * 2;
    lines = (hasRating || hasChips) && facts.length > 0 && one > inner ? 2 : 1;
    chipMax = flow === "columns" ? 12 : fit(inner - ratingW - (lines === 1 ? factsW : 0) - (s.gap + 2) * 2, 3);
  } else {
    placement = "stack";
    chipMax = fit(layout.itemWidth - s.padH * 2, 4);
  }

  layout.meta = metaFields.length > 0 ? { fields: metaFields, placement, lines } : null;
  layout.chips = hasChips ? { placement, wrap: flow === "columns", max: chipMax } : null;
  layout.height = flow === "columns" ? null : measureHeight(layout);
  return layout;
}

function factsLineHeight(layout: LinkLayout): number {
  const { meta, metrics } = layout;
  if (!meta) return 0;
  const hasRating = meta.fields.includes("rating");
  const hasFacts = meta.fields.some((f) => f !== "rating");
  return Math.max(hasRating ? metrics.star : 0, hasFacts ? metrics.metaLine : 0);
}

/** Height of the item for a given amount of text lines per slot. */
export function measureHeight(layout: LinkLayout, linesUsed?: Partial<Record<TextField, number>>): number {
  const { lead, text, meta, chips, metrics, flow } = layout;
  const slotH = (t: TextSlot) => t.lineHeight * Math.min(t.lines, linesUsed?.[t.field] ?? t.lines);

  if (flow === "rows") {
    const stack = text.reduce((h, t) => h + slotH(t), 0);
    const factsLine = meta || chips
      ? Math.max(factsLineHeight(layout), chips ? metrics.chipLine : 0)
      : 0;
    const below = (meta ?? chips)?.placement === "below";
    const belowH = meta?.lines === 2
      ? Math.max(meta.fields.includes("rating") ? metrics.star : 0, chips ? metrics.chipLine : 0) + Math.round(metrics.gap / 2) + metrics.metaLine
      : factsLine;
    const content = below ? stack + Math.round(metrics.gap / 2) + belowH : Math.max(stack, factsLine);
    return Math.ceil(metrics.padV * 2 + Math.max(lead?.size ?? 0, content));
  }

  const sections: number[] = [];
  if (lead && lead.placement !== "inline") sections.push(lead.size);
  text.forEach((t, i) => {
    const h = slotH(t);
    sections.push(i === 0 && lead?.placement === "inline" ? Math.max(lead.size, h) : h);
  });
  if (layout.kind === "text") {
    if (meta || chips) {
      const hasRating = !!meta?.fields.includes("rating");
      const hasFacts = !!meta?.fields.some((f) => f !== "rating");
      const lead1 = Math.max(hasRating ? metrics.star : 0, chips && !chips.wrap ? metrics.chipLine : 0);
      if (meta?.lines === 2) {
        sections.push(lead1, metrics.metaLine);
      } else {
        sections.push(Math.max(lead1, hasFacts ? metrics.metaLine : 0));
      }
      if (chips?.wrap) {
        if (!meta) sections.pop();
        sections.push(metrics.chipLine);
      }
    }
  } else {
    if (meta?.fields.includes("rating")) sections.push(metrics.star);
    if (meta?.fields.some((f) => f !== "rating")) sections.push(metrics.metaLine);
    if (chips) sections.push(metrics.chipLine);
  }
  const gaps = Math.max(0, sections.length - 1) * metrics.gap;
  return Math.ceil(metrics.padV * 2 + sections.reduce((a, b) => a + b, 0) + gaps + 2);
}

function measureMinWidth(layout: LinkLayout, metaFields: MetaField[], hasChips: boolean): number {
  const { flow, kind, lead, metrics, size } = layout;
  if (flow === "rows") return 0;
  if (flow === "columns") return MIN_WIDTH.masonry[size];
  if (kind === "text") return MIN_WIDTH.card[size];
  const facts = metaFields.filter((f): f is Exclude<MetaField, "rating"> => f !== "rating");
  const contentW = Math.max(
    lead?.size ?? 0,
    metaFields.includes("rating") ? metrics.columns.rating : 0,
    facts.reduce((w, f) => w + metrics.columns[f], 0) + Math.max(0, facts.length - 1) * (metrics.gap + 2),
    hasChips ? (chipWidth(metrics.chipFont) + CHIP_GAP) * 2 + plusChipWidth(metrics.chipFont) : 0,
  );
  return Math.ceil(contentW + metrics.padH * 2 + 8);
}

/** Every field that ends up in some slot — used to prove nothing is dropped. */
export function placedFields(layout: LinkLayout): LinkField[] {
  const out: LinkField[] = [];
  if (layout.lead) out.push("favicon");
  for (const t of layout.text) out.push(t.field);
  if (layout.chips) out.push("tags");
  if (layout.meta) out.push(...layout.meta.fields);
  return out;
}

/** Lines a string wraps to at a given font size and width (average glyph ≈ 0.55em). */
export function estimateLines(text: string | null | undefined, fontSize: number, width: number): number {
  if (!text) return 0;
  const perLine = Math.max(8, Math.floor(width / (fontSize * 0.55)));
  return Math.max(1, Math.ceil(text.length / perLine));
}

/** Content-driven height of one masonry tile (text lines clamp at the slot budget). */
export function estimateTileHeight(
  layout: LinkLayout,
  content: { title?: string | null; url?: string | null; description?: string | null; tagCount?: number },
  columnWidth: number,
): number {
  const inner = columnWidth - layout.metrics.padH * 2;
  const used: Partial<Record<TextField, number>> = {};
  layout.text.forEach((t, i) => {
    const w = i === 0 && layout.lead?.placement === "inline" ? inner - layout.lead.size - layout.metrics.gap : inner;
    used[t.field] = estimateLines(content[t.field], t.fontSize, w);
  });
  let h = measureHeight({ ...layout, flow: layout.flow === "columns" ? "grid" : layout.flow }, used);
  // A missing optional slot (no description) takes no space in content-sized tiles.
  for (const t of layout.text) if (used[t.field] === 0) h -= layout.metrics.gap;
  if (layout.chips?.wrap && content.tagCount) {
    const perRow = Math.max(1, Math.floor(inner / (layout.metrics.chipFont * 6)));
    h += (Math.ceil(Math.min(content.tagCount, layout.chips.max) / perRow) - 1) * (layout.metrics.chipLine + 4);
  } else if (layout.chips?.wrap && !content.tagCount) {
    h -= layout.metrics.chipLine + layout.metrics.gap;
  }
  return Math.max(layout.metrics.padV * 2 + 12, h);
}

/** Shortest-column placement: keeps reading order left→right while heights vary. */
export function distributeMasonry<T>(items: T[], heights: number[], columns: number, gap: number): T[][] {
  const cols: T[][] = Array.from({ length: Math.max(1, columns) }, () => []);
  const tops = new Array(cols.length).fill(0);
  items.forEach((item, i) => {
    let c = 0;
    for (let k = 1; k < tops.length; k++) if (tops[k] < tops[c]) c = k;
    cols[c].push(item);
    tops[c] += heights[i] + gap;
  });
  return cols;
}

/** Columns that fit a container for grid/masonry flows. */
export function columnsFor(layout: LinkLayout, containerWidth: number, gap: number): number {
  if (layout.flow === "rows" || containerWidth <= 0) return 1;
  return Math.max(1, Math.floor((containerWidth + gap) / (layout.minWidth + gap)));
}
