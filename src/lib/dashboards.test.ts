import { describe, it, expect } from "vitest";
import {
  DEFAULT_DASHBOARD,
  PAGE_COLS,
  PAGE_ROWS,
  dashboardOf,
  findFreeSpot,
  fitToPage,
  getDashboards,
  migrateBoard,
  nextDashboardName,
  type GridBox,
} from "./dashboards";
import { resolveDashboardShortcut } from "./board-shortcuts";

const ids = () => { let n = 0; return () => `p${++n}`; };
const inPage = (b: GridBox) => b.x >= 0 && b.y >= 0 && b.x + b.w <= PAGE_COLS && b.y + b.h <= PAGE_ROWS;
const overlap = (a: GridBox, b: GridBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("dashboard shortcuts", () => {
  const ctx = { searchMode: false, saveModalOpen: false, exitModalOpen: false };
  it("Alt+digit picks a page by position, using the physical key on macOS", () => {
    expect(resolveDashboardShortcut({ key: "2", code: "Digit2", altKey: true }, ctx)).toBe(1);
    expect(resolveDashboardShortcut({ key: "™", code: "Digit2", altKey: true }, ctx)).toBe(1);
    expect(resolveDashboardShortcut({ key: "2", code: "Digit2" }, ctx)).toBeNull();
    expect(resolveDashboardShortcut({ key: "2", code: "Digit2", altKey: true }, { ...ctx, searchMode: true })).toBeNull();
  });
});

describe("dashboards", () => {
  it("defaults to a single Home page and ignores malformed settings", () => {
    expect(getDashboards(null)).toEqual([DEFAULT_DASHBOARD]);
    expect(getDashboards({ dashboards: [{ id: 1 }] })).toEqual([DEFAULT_DASHBOARD]);
    expect(getDashboards({ dashboards: [{ id: "a", name: "Work" }] })).toEqual([{ id: "a", name: "Work" }]);
  });

  it("shows cards without a (valid) page on the first page", () => {
    const pages = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    expect(dashboardOf({ dashboardId: null }, pages)).toBe("a");
    expect(dashboardOf({ dashboardId: "gone" }, pages)).toBe("a");
    expect(dashboardOf({ dashboardId: "b" }, pages)).toBe("b");
  });

  it("names new pages without clashing", () => {
    expect(nextDashboardName([DEFAULT_DASHBOARD])).toBe("Page 2");
    expect(nextDashboardName([DEFAULT_DASHBOARD, { id: "x", name: "Page 3" }])).toBe("Page 4");
  });

  it("keeps boxes inside a page", () => {
    expect(fitToPage({ x: 30, y: 20, w: 40, h: 1 })).toEqual({ x: 0, y: PAGE_ROWS - 2, w: PAGE_COLS, h: 2 });
  });

  it("finds free spots top-left first and reports a full page", () => {
    expect(findFreeSpot([])).toEqual({ x: 0, y: 0, w: 6, h: 5 });
    expect(findFreeSpot([{ x: 0, y: 0, w: 6, h: 5 }])).toEqual({ x: 6, y: 0, w: 6, h: 5 });
    expect(findFreeSpot([{ x: 0, y: 0, w: PAGE_COLS, h: PAGE_ROWS }])).toBeNull();
  });

  it("migrates a short legacy board onto Home, rescaled and overlap-free", () => {
    const { dashboards, placements } = migrateBoard([
      { id: "a", layoutPosition: { x: 0, y: 0, w: 6, h: 4 } },
      { id: "b", layoutPosition: { x: 6, y: 0, w: 6, h: 4 } },
      { id: "c", layoutPosition: { x: 0, y: 4, w: 12, h: 3 } },
    ], ids());
    expect(dashboards).toEqual([DEFAULT_DASHBOARD]);
    expect(placements.a.layoutPosition).toEqual({ x: 0, y: 0, w: 6, h: 6 });
    expect(placements.c.layoutPosition).toEqual({ x: 0, y: 6, w: 12, h: 5 });
    expect(Object.values(placements).every((p) => p.dashboardId === "home")).toBe(true);
  });

  it("splits a tall legacy board into extra pages and places unpositioned cards", () => {
    const cards = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, layoutPosition: { x: (i % 2) * 12, y: Math.floor(i / 2) * 4, w: 12, h: 4 } }));
    cards.push({ id: "loose", layoutPosition: null as unknown as GridBox });
    const { dashboards, placements } = migrateBoard(cards, ids());
    expect(dashboards.map((d) => d.name)).toEqual(["Home", "Home 2", "Home 3"]);
    expect(Object.keys(placements)).toHaveLength(11);
    for (const d of dashboards) {
      const boxes = Object.values(placements).filter((p) => p.dashboardId === d.id).map((p) => p.layoutPosition);
      expect(boxes.length).toBeGreaterThan(0);
      boxes.forEach((b) => expect(inPage(b)).toBe(true));
      boxes.forEach((b, i) => boxes.slice(i + 1).forEach((o) => expect(overlap(b, o)).toBe(false)));
    }
    // reading order survives: the first row stays on Home
    expect(placements.c0.dashboardId).toBe("home");
    expect(placements.c9.dashboardId).not.toBe("home");
  });
});
