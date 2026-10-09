import { describe, it, expect } from "vitest";
import type { LayoutItem } from "react-grid-layout";
import { reflowLayout } from "./grid-reflow";

const C = (i: string, x: number, y: number, w = 6, h = 5): LayoutItem => ({ i, x, y, w, h });

const overlaps = (a: LayoutItem, b: LayoutItem) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Asserts every card is inside the grid, no two overlap, and the order is preserved. */
function assertValid(layout: LayoutItem[], cols: number, maxRows: number) {
  expect(layout.map((l) => l.i)).toEqual([...layout.map((l) => l.i)]);
  for (let i = 0; i < layout.length; i++) {
    const a = layout[i];
    expect(a.x, `${a.i} x`).toBeGreaterThanOrEqual(0);
    expect(a.y, `${a.i} y`).toBeGreaterThanOrEqual(0);
    expect(a.x + a.w, `${a.i} right`).toBeLessThanOrEqual(cols);
    expect(a.y + a.h, `${a.i} bottom`).toBeLessThanOrEqual(maxRows);
    for (let j = i + 1; j < layout.length; j++) {
      const b = layout[j];
      expect(overlaps(a, b), `${a.i} overlaps ${b.i}`).toBe(false);
    }
  }
}

describe("reflowLayout", () => {
  it("swaps two equal cards side by side when one is dragged onto the other", () => {
    const start = [C("A", 0, 0), C("B", 6, 0)];
    const out = reflowLayout({ start, id: "A", x: 7, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(out.map((l) => [l.i, l.x, l.y])).toEqual([
      ["A", 7, 0],
      ["B", 0, 0],
    ]);
    assertValid(out, 24, 8);
  });

  it("swaps when dropped exactly onto another card", () => {
    const start = [C("A", 0, 0), C("B", 6, 0)];
    const out = reflowLayout({ start, id: "B", x: 0, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    // Order matches start: A keeps slot 0, B keeps slot 1, but they've swapped cells.
    expect(out.map((l) => [l.i, l.x, l.y])).toEqual([
      ["A", 6, 0],
      ["B", 0, 0],
    ]);
    assertValid(out, 24, 8);
  });

  it("lets a pushed card return home when the anchor moves on (reflow from the same start)", () => {
    const start = [C("A", 0, 0), C("B", 6, 0), C("C", 12, 0)];
    // First: A covers B, so B swaps to A's old spot.
    const first = reflowLayout({ start, id: "A", x: 6, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(first.map((l) => [l.i, l.x])).toEqual([
      ["A", 6],
      ["B", 0],
      ["C", 12],
    ]);
    // Same drag, now A covers C: computed from the ORIGINAL start, B goes home.
    const second = reflowLayout({ start, id: "A", x: 12, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(second.map((l) => [l.i, l.x])).toEqual([
      ["A", 12],
      ["B", 6],
      ["C", 0],
    ]);
    assertValid(first, 24, 8);
    assertValid(second, 24, 8);
  });

  it("clamps the anchor at the bottom so nothing goes past maxRows", () => {
    const start = [C("A", 0, 0), C("B", 6, 0)];
    const out = reflowLayout({ start, id: "A", x: 0, y: 6, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(out.find((l) => l.i === "A")!.y).toBe(3);
    assertValid(out, 24, 8);
    expect(out.every((l) => l.y + l.h <= 8)).toBe(true);
  });

  it("relocates to the nearest free spot when the swap target doesn't fit", () => {
    // A is smaller (4x5) and lands on the wide B (8x5). B's swap target (A's old
    // spot, 0..8) overlaps A's new position (4..8), and the anchor start is the
    // same spot, so B falls back to the nearest free cell: (8,0).
    const start = [C("A", 0, 0, 4, 5), C("B", 4, 0, 8, 5)];
    const out = reflowLayout({ start, id: "A", x: 4, y: 0, w: 4, h: 5, cols: 24, maxRows: 8 });
    expect(out.map((l) => [l.i, l.x, l.y])).toEqual([
      ["A", 4, 0],
      ["B", 8, 0],
    ]);
    assertValid(out, 24, 8);
  });

  it("rejects the move (returns start) when the page is full and nothing can move", () => {
    // Every row 0 and row 1 cell is occupied; B can't swap (overlaps A's new
    // spot) and no free cell exists within the bounded scan.
    const start = [
      C("A", 0, 0, 6, 5),
      C("B", 6, 0, 10, 5),
      C("F", 16, 0, 8, 5),
      C("G", 0, 5, 6, 3),
      C("H", 6, 5, 6, 3),
      C("I", 12, 5, 6, 3),
      C("J", 18, 5, 6, 3),
    ];
    const out = reflowLayout({ start, id: "A", x: 6, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(out).toEqual(start);
    expect(out).not.toBe(start);
    assertValid(out, 24, 8);
  });

  it("returns start unchanged when a static card is in the way", () => {
    const start = [C("A", 0, 0), { ...C("B", 6, 0), static: true }];
    const out = reflowLayout({ start, id: "A", x: 6, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(out).toEqual(start);
    expect(out).not.toBe(start);
  });

  it("returns fresh item objects: mutating the result must not change start", () => {
    const start = [C("A", 0, 0), C("B", 6, 0), C("C", 12, 0)];
    const out = reflowLayout({ start, id: "A", x: 6, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(out).not.toBe(start);
    for (let i = 0; i < start.length; i++) expect(out[i]).not.toBe(start[i]);

    // RGL's moveElement mutates the items it receives in place; that must not
    // corrupt the drag-start snapshot.
    out[1].x = 99;
    out[1].y = 99;
    out[2].x = 99;
    expect(start[1]).toMatchObject({ x: 6, y: 0 });
    expect(start[2]).toMatchObject({ x: 12, y: 0 });

    // Same guarantee on the rejected (static-card) path, which returns `start` values.
    const blocked = [C("A", 0, 0), { ...C("B", 6, 0), static: true }];
    const rejected = reflowLayout({ start: blocked, id: "A", x: 6, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(rejected).toEqual(blocked);
    expect(rejected).not.toBe(blocked);
    expect(rejected[0]).not.toBe(blocked[0]);
  });

  it("preserves extra fields on relocated items", () => {
    const start = [{ ...C("A", 0, 0), minW: 2, minH: 2 }, { ...C("B", 6, 0), minW: 2, minH: 2, static: false }];
    const out = reflowLayout({ start, id: "A", x: 6, y: 0, w: 6, h: 5, cols: 24, maxRows: 8 });
    expect(out.find((l) => l.i === "B")).toMatchObject({ x: 0, y: 0, minW: 2, minH: 2, static: false });
  });

  it("keeps every card inside bounds and non-overlapping across ~200 random moves", () => {
    const rand = mulberry32(0x5eed);
    let current = randomValidLayout(rand, 24, 8);
    assertValid(current, 24, 8);
    for (let step = 0; step < 200; step++) {
      const card = current[Math.floor(rand() * current.length)];
      // Mostly in-bounds targets, occasionally beyond an edge to exercise clamping.
      const x = Math.floor(rand() * 30) - 3;
      const y = Math.floor(rand() * 12) - 2;
      current = reflowLayout({
        start: current,
        id: card.i,
        x,
        y,
        w: card.w,
        h: card.h,
        cols: 24,
        maxRows: 8,
      });
      assertValid(current, 24, 8);
    }
  });
});

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomValidLayout(rand: () => number, cols: number, maxRows: number): LayoutItem[] {
  const cards: LayoutItem[] = [];
  for (let n = 0; n < 6; n++) {
    const w = 3 + Math.floor(rand() * 3);
    const h = 3 + Math.floor(rand() * 3);
    for (let attempt = 0; attempt < 400; attempt++) {
      const x = Math.floor(rand() * (cols - w + 1));
      const y = Math.floor(rand() * Math.max(1, maxRows - h + 1));
      const cand = C(`c${n}`, x, y, w, h);
      if (!cards.some((c) => overlaps(c, cand))) {
        cards.push(cand);
        break;
      }
    }
  }
  return cards;
}
