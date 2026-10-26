/**
 * The single layout unit for Starboard.
 *
 * Everything that has a vertical rhythm is expressed in multiples of
 * `GRID_UNIT`: the dashboard row height, the gaps between cards, the link item
 * pitch, card headers and the top bar. The unit is derived from the link scale:
 * after tightening the sm/md/lg base spacing to the grid, the three row pitches
 * share a common divisor of 4px.
 */

export type LinkSize = "sm" | "md" | "lg";

/** Five steps from roomy to almost-touching. */
export const DENSITY_LEVELS = ["Loose", "Cozy", "Balanced", "Tight", "Nearly touching"] as const;

export type Density = 0 | 1 | 2 | 3 | 4;

export const DEFAULT_DENSITY: Density = 2;

const DENSITY_MULTIPLIERS = [1.75, 1.35, 1, 0.7, 0.5] as const;

/** The base unit every box dimension snaps to. */
export const GRID_UNIT = 4;

/** Fixed dashboard row height, independent of the viewport (12 × 4px). */
export const CARD_ROW_HEIGHT = 12 * GRID_UNIT;
export const CARD_HEADER_HEIGHT = 10 * GRID_UNIT;
export const TOP_BAR_HEIGHT = 14 * GRID_UNIT;

const CARD_GRID_GAP_BASE = 16;
const LINK_GAP_BASE = 6;
const LINK_PADDING_BASE = 8;

export function normalizeDensity(value: unknown): Density {
  const n = typeof value === "number" ? Math.round(value) : DEFAULT_DENSITY;
  return Math.max(0, Math.min(DENSITY_LEVELS.length - 1, n)) as Density;
}

export function densityMultiplier(density: Density = DEFAULT_DENSITY): number {
  return DENSITY_MULTIPLIERS[normalizeDensity(density)];
}

export function densityLabel(density: Density = DEFAULT_DENSITY): string {
  return DENSITY_LEVELS[normalizeDensity(density)];
}

/** Round a length up to the nearest whole grid unit. */
export function quantizeUnit(value: number): number {
  return Math.ceil(Math.max(0, value) / GRID_UNIT) * GRID_UNIT;
}

/** Scale a spacing value by density, then snap it to the grid. */
export function scaledSpacing(base: number, density: Density = DEFAULT_DENSITY): number {
  return quantizeUnit(base * densityMultiplier(density));
}

export function cardGridGap(density: Density = DEFAULT_DENSITY): number {
  return Math.max(GRID_UNIT, scaledSpacing(CARD_GRID_GAP_BASE, density));
}

export function linkGap(density: Density = DEFAULT_DENSITY): number {
  return scaledSpacing(LINK_GAP_BASE, density);
}

export function cardLinkPadding(density: Density = DEFAULT_DENSITY): number {
  return scaledSpacing(LINK_PADDING_BASE, density);
}

export const LINK_SCALE = {
  sm: { title: 12, body: 10, meta: 9, chip: 9, star: 15, starGap: 1.5, padV: 6, padH: 10, gap: 4, rowLead: 16, inlineLead: 16, stackLead: 28, glyphLead: 24 },
  md: { title: 13, body: 11, meta: 10, chip: 9, star: 18, starGap: 2, padV: 8, padH: 12, gap: 6, rowLead: 20, inlineLead: 20, stackLead: 36, glyphLead: 36 },
  lg: { title: 15, body: 12, meta: 11, chip: 10, star: 22, starGap: 2.5, padV: 10, padH: 14, gap: 8, rowLead: 28, inlineLead: 24, stackLead: 48, glyphLead: 56 },
} as const;

/**
 * The link scale with its spacing (padding and inter-slot gaps) density-scaled
 * and snapped to the grid. Type sizes never change with density.
 */
export function scaledLinkScale(size: LinkSize, density: Density = DEFAULT_DENSITY) {
  const s = LINK_SCALE[size];
  return {
    ...s,
    padV: scaledSpacing(s.padV, density),
    padH: scaledSpacing(s.padH, density),
    gap: scaledSpacing(s.gap, density),
  };
}

/** Distance from one link row's top to the next row's top. */
export function linkPitch(itemHeight: number, gap: number): number {
  return Math.max(1, itemHeight) + Math.max(0, gap);
}

/**
 * Largest whole number of link rows that fits in `available` px.
 *
 * `itemHeight` is either one pitch for every row (fixed-height flows) or the
 * actual height of each row in order (content-sized tile grids, where rows can
 * differ). `leadingPadding` is the flow's top padding (card view); each
 * virtualized row is itself `itemHeight + gap` tall, so `height` is always a
 * whole-row boundary. The leftover stays empty below the clipped viewport.
 *
 * For a row list, `pitch` is the last included row's pitch (the first row's
 * when none fit).
 */
export function fitWholeRows(
  available: number,
  itemHeight: number | readonly number[],
  gap: number,
  leadingPadding = 0,
): { rows: number; height: number; pitch: number } {
  const budget = Math.floor(Math.max(0, available) / GRID_UNIT) * GRID_UNIT;
  const lead = Math.min(Math.max(0, leadingPadding), budget);
  const heights = Array.isArray(itemHeight) ? (itemHeight as readonly number[]) : null;

  if (heights) {
    let rows = 0;
    let height = lead;
    let pitch = heights.length > 0 ? linkPitch(heights[0], gap) : linkPitch(0, gap);
    for (const rowHeight of heights) {
      const rowPitch = linkPitch(rowHeight, gap);
      if (height + rowPitch > budget) break;
      height += rowPitch;
      pitch = rowPitch;
      rows++;
    }
    return { rows, height, pitch };
  }

  const pitch = linkPitch(itemHeight as number, gap);
  const rows = Math.floor(Math.max(0, budget - lead) / pitch);
  return { rows, height: lead + rows * pitch, pitch };
}

/**
 * The density the board should render. While the settings panel is open the
 * pending slider value is used immediately (live preview); otherwise the
 * persisted value wins.
 */
export function previewDensity(stored: unknown, pending: Density, previewing: boolean): Density {
  return previewing ? normalizeDensity(pending) : normalizeDensity(stored);
}
