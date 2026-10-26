import { describe, it, expect } from "vitest";
import {
  boxOverlapsAny,
  cardViewportHeight,
  fitToContent,
  rowsForContentHeight,
  rowsForVisiblePage,
  type CardBox,
} from "./card-fit";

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

const ROW = 48;
const GAP = 16;
const HEADER = 40;
const rowsFor = (contentHeight: number) =>
  rowsForContentHeight(contentHeight, { rowHeight: ROW, gap: GAP, headerHeight: HEADER });

describe("snap to fit regressions", () => {
  it("grows a card that was resized smaller using its measured content height", () => {
    // The old width estimate thought 8 small tiles fit in 5 rows; the rendered
    // list is one column and needs 7.
    const box = C(0, 0, 6, 2);
    const needed = rowsFor(352);
    expect(needed).toBe(7);

    const out = fitToContent({
      box,
      obstacles: [C(0, 8, 6, 4)],
      cols: 24,
      rows: 12,
      heightForWidth: () => needed,
    });

    expect(out.box).toEqual(C(0, 0, 6, 7));
    expect(out.fits).toBe(true);
  });

  it("grows a wide card into the free rows before the next card below", () => {
    const box = C(18, 0, 6, 8);
    const needed = rowsFor(562);
    expect(needed).toBe(10);

    const below = C(18, 11, 6, 1);
    const out = fitToContent({
      box,
      obstacles: [below],
      cols: 24,
      rows: 12,
      heightForWidth: () => needed,
    });

    expect(out.box).toEqual(C(18, 0, 6, 10));
    expect(out.fits).toBe(true);
    expectValid(out.box, [below], 24, 12);
  });

  it("grows a bottom card toward the page edge and leaves the rest to scroll", () => {
    const box = C(6, 8, 6, 2);
    const out = fitToContent({
      box,
      obstacles: [],
      cols: 24,
      rows: 12,
      heightForWidth: () => rowsFor(562),
    });

    // Rows 8..12 are available; use all of them even though the content needs more.
    expect(out.box).toEqual(C(6, 8, 6, 4));
    expect(out.fits).toBe(false);
  });

  it("may grow past the viewport when the grid itself extends there", () => {
    const box = C(6, 8, 6, 2);
    const out = fitToContent({
      box,
      obstacles: [],
      cols: 24,
      // The page grid runs past the (12-row) viewport, so rows 12..16 are valid.
      rows: 16,
      heightForWidth: () => rowsFor(352),
    });

    expect(out.box).toEqual(C(6, 8, 6, 7));
    expect(out.fits).toBe(true);
  });

  it("grows a bottom-row card into the free space below the grid container", () => {
    // 1440x900: the grid starts at y=80 and the visible main ends at y=900.
    // Twelve rows only reach y=832, so the grid's current height is not the cap.
    const rows = rowsForVisiblePage({
      gridTop: 80,
      pageBottom: 900,
      rowHeight: ROW,
      gap: GAP,
    });
    expect(rows).toBe(13);

    const box = C(6, 8, 6, 4);
    const out = fitToContent({
      box,
      obstacles: [],
      cols: 24,
      rows,
      heightForWidth: () => rowsFor(10_000),
    });

    expect(out.box).toEqual(C(6, 8, 6, 5));
    expect(out.box.y + out.box.h).toBe(13);
    expect(out.fits).toBe(false);
  });

  it("still stops at the next card below in an overlapping column", () => {
    const box = C(6, 8, 6, 4);
    const below = C(6, 13, 6, 2);
    const out = fitToContent({
      box,
      obstacles: [below],
      cols: 24,
      rows: 13,
      heightForWidth: () => rowsFor(10_000),
    });

    expect(out.box).toEqual(C(6, 8, 6, 5));
    expectValid(out.box, [below], 24, 13);
  });

  it("honours bottom padding when a page reserves it", () => {
    expect(rowsForVisiblePage({
      gridTop: 80,
      pageBottom: 900,
      rowHeight: ROW,
      gap: GAP,
      bottomPadding: 24,
    })).toBe(12);
  });
});

describe("card viewport height", () => {
  it("uses the full box when every link already fits (no fake scrollbar)", () => {
    expect(cardViewportHeight({
      available: 454,
      contentHeight: 352,
      lastVisibleBottom: 344,
      allItemsRendered: true,
    })).toBe(454);
  });

  it("ignores a trailing virtualizer gap when all items fit", () => {
    expect(cardViewportHeight({
      available: 300,
      contentHeight: 308,
      lastVisibleBottom: 300,
      allItemsRendered: true,
    })).toBe(300);
  });

  it("clips to the last whole row only when real content continues below", () => {
    expect(cardViewportHeight({
      available: 300,
      contentHeight: 472,
      lastVisibleBottom: 288,
      allItemsRendered: false,
    })).toBe(288);
  });
});
