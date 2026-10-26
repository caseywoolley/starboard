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

/**
 * A page's own look. Absent → the page inherits the global appearance from the
 * settings row. Stored inline on the `dashboards` JSONB, so no schema change.
 */
export type DashboardAppearance = {
  backgroundImage: string | null;
  backgroundOverlayOpacity: number;
  backgroundBlur: number;
  backgroundTintColor: string | null;
  backgroundTintStrength: number;
  theme: "glass-dark" | "glass-light";
  glassOpacity: number;
  glassBlur: number;
  glassShadow: number;
};
export type Dashboard = { id: string; name: string; appearance?: DashboardAppearance };
export type GridBox = { x: number; y: number; w: number; h: number };

export const APPEARANCE_KEYS = [
  "backgroundImage", "backgroundOverlayOpacity", "backgroundBlur", "backgroundTintColor", "backgroundTintStrength",
  "theme", "glassOpacity", "glassBlur", "glassShadow",
] as const satisfies readonly (keyof DashboardAppearance)[];

const clampInt = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;

/** Validates an untrusted appearance blob; returns undefined when it isn't an object. */
export function sanitizeAppearance(raw: unknown): DashboardAppearance | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const a = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const tint = str(a.backgroundTintColor, 16);
  return {
    backgroundImage: str(a.backgroundImage, 2048),
    backgroundOverlayOpacity: clampInt(a.backgroundOverlayOpacity, -100, 100, 0),
    backgroundBlur: clampInt(a.backgroundBlur, 0, 40, 0),
    backgroundTintColor: tint && /^#[0-9a-f]{3,8}$/i.test(tint) ? tint : null,
    backgroundTintStrength: clampInt(a.backgroundTintStrength, 0, 100, 0),
    theme: a.theme === "glass-light" ? "glass-light" : "glass-dark",
    glassOpacity: clampInt(a.glassOpacity, 0, 95, 75),
    glassBlur: clampInt(a.glassBlur, 0, 40, 20),
    glassShadow: clampInt(a.glassShadow, 0, 100, 30),
  };
}

/** The appearance a page actually shows: its own override, else the global settings. */
export function effectiveAppearance(
  global: Partial<Record<keyof DashboardAppearance, unknown>> | null | undefined,
  dashboard: Dashboard | undefined,
): DashboardAppearance {
  return dashboard?.appearance ?? sanitizeAppearance(global ?? {})!;
}

export type AppearanceScope = "global" | "dashboard";

/**
 * Settings PATCH for an appearance edit. "dashboard" stores the look on the
 * active page only; "global" updates the shared look and drops the active
 * page's override so it inherits again.
 */
export function appearanceSavePayload(
  scope: AppearanceScope,
  appearance: DashboardAppearance,
  dashboards: Dashboard[],
  activeId: string,
): Record<string, unknown> {
  if (scope === "dashboard") {
    return { dashboards: dashboards.map((d) => (d.id === activeId ? { ...d, appearance: { ...appearance } } : d)) };
  }
  const payload: Record<string, unknown> = { ...appearance };
  if (dashboards.some((d) => d.id === activeId && d.appearance)) {
    payload.dashboards = dashboards.map((d) => {
      if (d.id !== activeId) return d;
      const { appearance: _drop, ...rest } = d;
      void _drop;
      return rest;
    });
  }
  return payload;
}

/** Sanitizes a client-supplied page list (ids, names, optional appearance). */
export function sanitizeDashboards(raw: unknown): Dashboard[] {
  const pages = Array.isArray(raw) ? raw : [];
  return pages
    .filter((d: unknown): d is { id: string; name: string; appearance?: unknown } =>
      !!d && typeof (d as { id?: unknown }).id === "string" && typeof (d as { name?: unknown }).name === "string")
    .map((d) => {
      const page: Dashboard = { id: d.id.slice(0, 64), name: d.name.trim().slice(0, 60) || "Untitled" };
      const appearance = sanitizeAppearance(d.appearance);
      if (appearance) page.appearance = appearance;
      return page;
    });
}

export const PAGE_COLS = 24;
export const PAGE_ROWS = 12;
export const DEFAULT_DASHBOARD: Dashboard = { id: "home", name: "Home" };
/** Legacy boards used 80px rows and scrolled; a page row is ~2/3 of that on a laptop screen. */
export const LEGACY_ROW_SCALE = 1.5;
const NEW_CARD = { w: 6, h: 5 };

export function getDashboards(settings: { dashboards?: unknown } | null | undefined): Dashboard[] {
  const list = settings?.dashboards;
  if (Array.isArray(list)) {
    const valid = sanitizeDashboards(list);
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

/**
 * Clamp a box inside one page. `rows` defaults to the nominal page height; the
 * dashboard passes the rows that actually fit on screen so a snapped
 * bottom-row card can keep the extra row it grew into.
 */
export function fitToPage(box: GridBox, rows: number = PAGE_ROWS): GridBox {
  const maxRows = Math.max(2, Math.floor(rows));
  const w = Math.max(1, Math.min(PAGE_COLS, Math.round(box.w)));
  const h = Math.max(2, Math.min(maxRows, Math.round(box.h)));
  return {
    w, h,
    x: Math.max(0, Math.min(PAGE_COLS - w, Math.round(box.x))),
    y: Math.max(0, Math.min(maxRows - h, Math.round(box.y))),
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
