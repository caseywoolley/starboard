/**
 * One-shot “snap to fit” math for a dashboard card.
 *
 * A card may grow taller and (when that helps) wider so every matching link is
 * visible at once. It may never overlap another card and never leaves the
 * page: the page edge and the next card below/right are hard limits. This file
 * is intentionally pure — the caller supplies `heightForWidth` because the
 * content height depends on the links, display settings and density.
 */

export type CardBox = { x: number; y: number; w: number; h: number };

export type FitToContentArgs = {
  box: CardBox;
  /** Every other card on the page. */
  obstacles: readonly CardBox[];
  cols: number;
  rows: number;
  minW?: number;
  minH?: number;
  /** Card height (in grid rows) needed to show all content at `w` columns. */
  heightForWidth: (w: number) => number;
};

export type FitToContentResult = {
  box: CardBox;
  /** False when the content still overflows at the largest allowed box. */
  fits: boolean;
};

const overlaps = (a: CardBox, b: CardBox): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The most a card can grow down before the page edge or a card below/over it. */
function maxHeightAt(box: CardBox, obstacles: readonly CardBox[], rows: number): number {
  let max = rows - box.y;
  for (const o of obstacles) {
    // Only cards sharing the column band can block a downward grow.
    if (o.x < box.x + box.w && o.x + o.w > box.x && o.y >= box.y) {
      max = Math.min(max, o.y - box.y);
    }
  }
  return Math.max(0, max);
}

/** The most a card can grow right without touching a card at its current height. */
function maxWidthAt(box: CardBox, obstacles: readonly CardBox[], cols: number): number {
  let max = cols - box.x;
  for (const o of obstacles) {
    // A card that vertically overlaps the current band blocks widening.
    if (o.y < box.y + box.h && o.y + o.h > box.y && o.x >= box.x + box.w) {
      max = Math.min(max, o.x - box.x);
    }
  }
  return Math.max(1, max);
}

/**
 * Grow a card to fit its content. Width only increases when the current width
 * would need more height than the space below allows, so a card that already
 * fits vertically keeps its width.
 *
 * Preference order: the narrowest width whose required height fits. If none
 * fit, use the widest allowed box and stop at the first obstacle, leaving the
 * rest to scroll inside the card (the caller can surface `fits: false`).
 */
export function fitToContent({
  box,
  obstacles,
  cols,
  rows,
  minW = 1,
  minH = 1,
  heightForWidth,
}: FitToContentArgs): FitToContentResult {
  const startW = Math.max(1, Math.min(Math.round(box.w), cols - box.x));
  const maxW = Math.min(cols - box.x, maxWidthAt({ ...box, w: startW }, obstacles, cols));
  const minHeight = Math.max(box.h, minH);
  let fallback: { box: CardBox; fits: boolean } | null = null;

  for (let w = startW; w <= maxW; w++) {
    const needed = Math.max(minHeight, Math.ceil(heightForWidth(w)));
    const capacity = Math.max(minHeight, maxHeightAt({ ...box, w }, obstacles, rows));
    const h = Math.min(needed, capacity);
    const candidate = { ...box, w: Math.max(1, Math.min(w, cols - box.x)), h };
    const fits = needed <= capacity;

    if (fits) return { box: candidate, fits: true };
    // Nothing fits: keep the box that shows the most content. Prefer the
    // narrowest width among equals so a cap-limited card is not widened for
    // free (which would also be an unnecessary change to the user's layout).
    if (
      !fallback ||
      candidate.h > fallback.box.h ||
      (candidate.h === fallback.box.h && candidate.w < fallback.box.w)
    ) {
      fallback = { box: candidate, fits: false };
    }
  }

  const w = Math.min(Math.max(startW, maxW), cols - box.x);
  const h = Math.max(minH, Math.min(box.h, rows - box.y));
  const safe = fallback ?? { box: { ...box, w, h }, fits: false };
  return {
    box: {
      ...box,
      w: Math.max(1, Math.min(safe.box.w, cols - box.x)),
      h: Math.max(1, Math.min(safe.box.h, rows - box.y)),
    },
    fits: safe.fits,
  };
}

export function boxOverlapsAny(box: CardBox, obstacles: readonly CardBox[]): boolean {
  return obstacles.some((o) => overlaps(box, o));
}

/** Card chrome used when turning a measured content height into grid rows. */
export type CardHeightMetrics = {
  rowHeight: number;
  gap: number;
  headerHeight: number;
};

/**
 * How many whole grid rows fit between the grid's top edge and the bottom of
 * the visible page. The grid container itself only spans its current content,
 * so it cannot be used as the page boundary: a bottom-row card may grow into
 * the free space below it as long as every row still ends on screen.
 *
 * Rows are `rowHeight` tall with a `gap` between them; the last row does not
 * need a trailing gap. `bottomPadding` reserves breathing room below the last
 * row when the caller's page has it.
 */
export function rowsForVisiblePage({
  gridTop,
  pageBottom,
  rowHeight,
  gap,
  bottomPadding = 0,
}: {
  /** Top edge of the grid in viewport coordinates. */
  gridTop: number;
  /** Visible bottom edge of the page in viewport coordinates. */
  pageBottom: number;
  rowHeight: number;
  gap: number;
  bottomPadding?: number;
}): number {
  const pitch = rowHeight + gap;
  const available = pageBottom - Math.max(0, bottomPadding) - gridTop;
  if (!(pitch > 0) || !(available > 0)) return 0;
  return Math.max(0, Math.floor((available + Math.max(0, gap) + 0.5) / pitch));
}

/**
 * Rows needed to show a measured content height (the link list's full
 * `scrollHeight`, never the clipped viewport). Grid rows are whole units, so
 * round up and include the gap after the last row, matching react-grid-layout's
 * `h * rowHeight + (h - 1) * gap` box.
 */
export function rowsForContentHeight(
  contentHeight: number,
  { rowHeight, gap, headerHeight }: CardHeightMetrics,
  minRows = 1,
): number {
  const pitch = rowHeight + gap;
  if (!(pitch > 0)) return Math.max(1, Math.round(minRows));
  const total = Math.max(0, headerHeight) + Math.max(0, contentHeight);
  return Math.max(1, Math.round(minRows), Math.ceil((total + Math.max(0, gap)) / pitch));
}

/**
 * Height the link viewport should actually get.
 *
 * Whole-row clipping is only for hiding a partial row when there is real
 * content below. When every item is rendered and the last one ends inside the
 * available box, the viewport must use the full box: otherwise the virtual
 * list's trailing gap (which is part of `scrollHeight` but not of the last
 * item) creates a scrollbar with empty space below it.
 */
export function cardViewportHeight({
  available,
  contentHeight,
  lastVisibleBottom,
  allItemsRendered,
}: {
  available: number;
  /** Full content height (`scrollHeight`), including any trailing row gap. */
  contentHeight: number;
  /** Bottom of the last item that fits, relative to the scroll content origin. */
  lastVisibleBottom: number;
  allItemsRendered: boolean;
}): number {
  if (available <= 0) return 0;
  const fitsAll =
    contentHeight <= available + 0.5 ||
    (allItemsRendered && lastVisibleBottom <= available + 0.5);
  if (fitsAll) return available;
  if (lastVisibleBottom > 0) return Math.min(available, lastVisibleBottom);
  return available;
}
