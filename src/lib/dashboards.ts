/**
 * Dashboards: named, fixed-size (non-scrolling) pages of cards.
 *
 * The page list lives on the user's settings row (`dashboards`), so it rides
 * the same local-first path as theme/background (localStorage + IndexedDB +
 * optimistic PATCH). Each card points at its page with `dashboardId`; a card
 * with no page (or a page that no longer exists) shows on the first page.
 *
 * A page is a grid of `PAGE_COLS` × `PAGE_ROWS` cells that is scaled to fill
 * the viewport, so a board looks the same on every screen and never scrolls.
 */

export type Dashboard = { id: string; name: string };
export type GridBox = { x: number; y: number; w: number; h: number };

export const PAGE_COLS = 24;
export const PAGE_ROWS = 12;
export const DEFAULT_DASHBOARD: Dashboard = { id: "home", name: "Home" };
/** Legacy boards used 80px rows and scrolled; a page row is ~2/3 of that on a laptop screen. */
export const LEGACY_ROW_SCALE = 1.5;
const NEW_CARD = { w: 6, h: 5 };

export function getDashboards(settings: { dashboards?: unknown } | null | undefined): Dashboard[] {
  const list = settings?.dashboards;
  if (Array.isArray(list)) {
    const valid = list.filter((d): d is Dashboard => !!d && typeof d.id === "string" && typeof d.name === "string");
    if (valid.length > 0) return valid;
  }
  return [DEFAULT_DASHBOARD];
}

/** Which page a card lives on (unknown/missing page → first page). */
export function dashboardOf(card: { dashboardId?: string | null }, dashboards: Dashboard[]): string {
  const id = card.dashboardId;
  return id && dashboards.some((d) => d.id === id) ? id : dashboards[0].id;
}

export function nextDashboardName(dashboards: Dashboard[]): string {
  const names = new Set(dashboards.map((d) => d.name.toLowerCase()));
  for (let n = dashboards.length + 1; ; n++) if (!names.has(`page ${n}`)) return `Page ${n}`;
}

/** Clamp a box inside one page. */
export function fitToPage(box: GridBox): GridBox {
  const w = Math.max(1, Math.min(PAGE_COLS, Math.round(box.w)));
  const h = Math.max(2, Math.min(PAGE_ROWS, Math.round(box.h)));
  return {
    w, h,
    x: Math.max(0, Math.min(PAGE_COLS - w, Math.round(box.x))),
    y: Math.max(0, Math.min(PAGE_ROWS - h, Math.round(box.y))),
  };
}

const overlaps = (a: GridBox, b: GridBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** First free spot (top-left first) for a box of the given size, or null when the page is full. */
export function findFreeSpot(taken: GridBox[], size: { w: number; h: number } = NEW_CARD): GridBox | null {
  for (const s of [size, { w: Math.max(3, size.w - 2), h: Math.max(3, size.h - 1) }, { w: 3, h: 3 }]) {
    for (let y = 0; y + s.h <= PAGE_ROWS; y++) {
      for (let x = 0; x + s.w <= PAGE_COLS; x++) {
        const box = { x, y, w: s.w, h: s.h };
        if (!taken.some((t) => overlaps(t, box))) return box;
      }
    }
  }
  return null;
}

/**
 * One-time migration of a legacy scrolling board onto fixed pages.
 *
 * Rows are rescaled to page rows, then the board is cut into page-height
 * bands: everything that started in band N lands on page N. A card that
 * crossed a band edge is lifted to fit; cards with no stored position are
 * placed into free spots. Overflow pages are named "Home 2", "Home 3", …
 */
export function migrateBoard(
  cards: Array<{ id: string; layoutPosition: GridBox | null }>,
  makeId: () => string = () => crypto.randomUUID(),
): { dashboards: Dashboard[]; placements: Record<string, { dashboardId: string; layoutPosition: GridBox }> } {
  const pages: Array<{ dashboard: Dashboard; boxes: GridBox[] }> = [{ dashboard: DEFAULT_DASHBOARD, boxes: [] }];
  const page = (n: number) => {
    while (pages.length <= n) pages.push({ dashboard: { id: makeId(), name: `Home ${pages.length + 1}` }, boxes: [] });
    return pages[n];
  };
  const placements: Record<string, { dashboardId: string; layoutPosition: GridBox }> = {};
  const place = (id: string, n: number, box: GridBox) => {
    const p = page(n);
    p.boxes.push(box);
    placements[id] = { dashboardId: p.dashboard.id, layoutPosition: box };
  };

  const positioned = cards
    .filter((c) => c.layoutPosition)
    .map((c) => ({ id: c.id, y: c.layoutPosition!.y * LEGACY_ROW_SCALE, box: c.layoutPosition! }))
    .sort((a, b) => a.y - b.y || a.box.x - b.box.x);

  for (const c of positioned) {
    let n = Math.floor(c.y / PAGE_ROWS);
    const scaled = fitToPage({ x: c.box.x, y: c.y - n * PAGE_ROWS, w: c.box.w, h: c.box.h * LEGACY_ROW_SCALE });
    // Two legacy cards can collide after rounding; move on to a free spot or the next page.
    while (page(n).boxes.some((b) => overlaps(b, scaled))) {
      const spot = findFreeSpot(page(n).boxes, scaled);
      if (spot) { Object.assign(scaled, spot); break; }
      n++;
    }
    place(c.id, n, scaled);
  }

  for (const c of cards.filter((c) => !c.layoutPosition)) {
    let n = 0;
    let spot = findFreeSpot(page(n).boxes);
    while (!spot) spot = findFreeSpot(page(++n).boxes);
    place(c.id, n, spot);
  }

  return { dashboards: pages.map((p) => p.dashboard), placements };
}
