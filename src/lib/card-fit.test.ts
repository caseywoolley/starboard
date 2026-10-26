import { describe, it, expect } from "vitest";
import { boxOverlapsAny, fitToContent, type CardBox } from "./card-fit";

const C = (x: number, y: number, w: number, h: number): CardBox => ({ x, y, w, h });

function expectValid(box: CardBox, obstacles: CardBox[], cols: number, rows: number) {
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.w).toBeLessThanOrEqual(cols);
  expect(box.y + box.h).toBeLessThanOrEqual(rows);
  expect(boxOverlapsAny(box, obstacles)).toBe(false);
}

describe("fitToContent", () => {
  it("only grows the height when the current width already fits", () => {
    const box = C(0, 0, 6, 3);
    const out = fitToContent({
      box,
      obstacles: [],
      cols: 24,
      rows: 12,
      heightForWidth: () => 5,
    });
    expect(out).toEqual({ box: C(0, 0, 6, 5), fits: true });
  });

  it("widens when the card below leaves too little room, then stops before it", () => {
    const box = C(0, 0, 6, 3);
    const below = C(0, 6, 6, 5);
    // With 6 columns every link is on its own tall row; 12 columns halves it.
    const out = fitToContent({
      box,
      obstacles: [below],
      cols: 24,
      rows: 12,
      heightForWidth: (w) => (w >= 12 ? 4 : 10),
    });
    expect(out.box).toEqual(C(0, 0, 12, 4));
    expect(out.fits).toBe(true);
    expectValid(out.box, [below], 24, 12);
  });

  it("stops at the next card to the right", () => {
    const box = C(0, 0, 6, 3);
    const right = C(10, 0, 6, 5);
    const out = fitToContent({
      box,
      obstacles: [right],
      cols: 24,
      rows: 12,
      heightForWidth: () => 9,
    });
    // It may use columns 0..9, but never overlap the card starting at 10.
    expect(out.box.w).toBeLessThanOrEqual(10);
    expect(out.box.h).toBe(9);
    expectValid(out.box, [right], 24, 12);
  });

  it("stops at the page edge and reports when content still scrolls", () => {
    const box = C(18, 0, 6, 3);
    const out = fitToContent({
      box,
      obstacles: [],
      cols: 24,
      rows: 12,
      heightForWidth: () => 14,
    });
    expect(out.box).toEqual(C(18, 0, 6, 12));
    expect(out.fits).toBe(false);
  });

  it("never shrinks a card that is already bigger than its content", () => {
    const box = C(4, 2, 8, 7);
    const out = fitToContent({
      box,
      obstacles: [],
      cols: 24,
      rows: 12,
      heightForWidth: () => 2,
    });
    expect(out.box).toEqual(box);
    expect(out.fits).toBe(true);
  });

  it("keeps a grown box inside the page and clear of every neighbour", () => {
    const box = C(6, 2, 6, 4);
    const obstacles = [C(0, 2, 6, 4), C(12, 2, 6, 4), C(6, 8, 6, 4)];
    const out = fitToContent({
      box,
      obstacles,
      cols: 24,
      rows: 12,
      heightForWidth: (w) => 12 - w / 2,
    });
    expectValid(out.box, obstacles, 24, 12);
    expect(out.box.x).toBe(box.x);
    expect(out.box.y).toBe(box.y);
  });
});
