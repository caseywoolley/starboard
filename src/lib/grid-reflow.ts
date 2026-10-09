import type { LayoutItem } from "react-grid-layout";

/**
 * Computes a non-overlapping layout after a card is dragged/resized, so the
 * cards it now overlaps move out of the way live during the drag. The result is
 * always computed from the layout captured at drag START (never the current,
 * mid-drag one), so a card that moved aside comes back as soon as the anchor no
 * longer covers it.
 *
 * - The anchor is clamped to the grid (0<=x<=cols-w, 0<=y<=maxRows-h).
 * - Items that don't overlap the anchor keep their start positions.
 * - Overlapped items (in y,x order) try, in order: swap into the anchor's old
 *   spot (shifted by the anchor's movement), the anchor's start position, then
 *   the nearest free cell to their own start position.
 * - If any overlapped item is static, or one can't be placed, `start` is
 *   returned unchanged (the move is rejected).
 */
export interface ReflowArgs {
  start: LayoutItem[];
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cols: number;
  maxRows: number;
}

const overlaps = (a: LayoutItem, b: LayoutItem): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export function reflowLayout({ start, id, x, y, w, h, cols, maxRows }: ReflowArgs): LayoutItem[] {
  // Never return `start` itself or its item objects: the caller (RGL's
  // compactor) mutates the items it receives in place on every drag tick, so a
  // shared reference would corrupt the drag-start snapshot we reflow from.
  const copy = (layout: LayoutItem[]) => layout.map((l) => ({ ...l }));

  const anchor = start.find((l) => l.i === id);
  if (!anchor) return copy(start);

  const maxY = Number.isFinite(maxRows) ? Math.floor(maxRows) : Infinity;
  const ax = Math.min(Math.max(x, 0), Math.max(cols - w, 0));
  const ay = Math.min(Math.max(y, 0), Math.max(maxY - h, 0));
  const anchorNew: LayoutItem = { ...anchor, x: ax, y: ay, w, h };

  const inBounds = (l: LayoutItem) =>
    l.x >= 0 && l.x + l.w <= cols && l.y >= 0 && l.y + l.h <= maxY;

  const overlapped = start.filter((l) => l.i !== id && overlaps(anchorNew, l));
  if (overlapped.some((l) => l.static)) return copy(start);

  // Everything already placed: the anchor in its new spot plus every card the
  // anchor doesn't overlap (they stay where they are).
  const rest = start.filter((l) => l.i !== id && !overlapped.includes(l));
  const placed: LayoutItem[] = [anchorNew, ...rest];

  const bottomStart = start.reduce((m, l) => Math.max(m, l.y + l.h), 0);

  const nearestFreeCell = (item: LayoutItem): LayoutItem | null => {
    const yCeil = Math.min(maxY, bottomStart + anchor.h + item.h) - item.h;
    let best: LayoutItem | null = null;
    let bestDist = Infinity;
    for (let yy = 0; yy <= yCeil; yy++) {
      for (let xx = 0; xx <= cols - item.w; xx++) {
        const cand = { ...item, x: xx, y: yy };
        if (!inBounds(cand) || placed.some((p) => overlaps(cand, p))) continue;
        const dx = xx - item.x;
        const dy = yy - item.y;
        const dist = dx * dx + dy * dy;
        // Scanning y then x ascending means the first minimal-distance cell is
        // the one with the smallest y, then x.
        if (dist < bestDist) {
          bestDist = dist;
          best = cand;
        }
      }
    }
    return best;
  };

  const sorted = [...overlapped].sort((a, b) => a.y - b.y || a.x - b.x);
  const relocated = new Map<string, LayoutItem>();
  for (const item of sorted) {
    const swap = { ...item, x: item.x + (anchor.x - ax), y: item.y + (anchor.y - ay) };
    const atAnchorStart = { ...item, x: anchor.x, y: anchor.y };
    let chosen: LayoutItem | null = null;
    for (const cand of [swap, atAnchorStart]) {
      if (inBounds(cand) && !placed.some((p) => overlaps(cand, p))) {
        chosen = cand;
        break;
      }
    }
    if (!chosen) chosen = nearestFreeCell(item);
    if (!chosen) return copy(start);
    placed.push(chosen);
    relocated.set(item.i, chosen);
  }

  return start.map((l) => (l.i === id ? anchorNew : relocated.get(l.i) ?? { ...l }));
}
