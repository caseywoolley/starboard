import { describe, it, expect } from "vitest";
import {
  ALL_FIELDS,
  columnsFor,
  estimateTileHeight,
  resolveLinkLayout,
  type LinkView,
} from "./link-layout";
import { DEFAULT_DISPLAY_SETTINGS } from "./display-defaults";
import {
  CARD_ROW_HEIGHT,
  DENSITY_LEVELS,
  GRID_UNIT,
  cardGridGap,
  cardLinkPadding,
  fitWholeRows,
  linkGap,
  linkPitch,
  type Density,
  type LinkSize,
} from "./grid-unit";

const SIZES: LinkSize[] = ["sm", "md", "lg"];
const VIEWS: LinkView[] = ["row", "card"];
const DENSITIES: Density[] = [0, 1, 2, 3, 4];
const COMBOS = [
  ["favicon"],
  ["favicon", "title"],
  ["title", "tags"],
  ["favicon", "title", "url", "description", "tags", "rating", "added", "visited", "visits", "source"],
] as const;

describe("unified grid unit", () => {
  it("keeps the card grid on whole units", () => {
    expect(CARD_ROW_HEIGHT % GRID_UNIT).toBe(0);
    for (const density of DENSITIES) {
      expect(cardGridGap(density) % GRID_UNIT).toBe(0);
      expect(cardLinkPadding(density) % GRID_UNIT).toBe(0);
      expect(linkGap(density) % GRID_UNIT).toBe(0);
    }
  });

  it("makes every link pitch an integer multiple of U for every size and density", () => {
    for (const density of DENSITIES) {
      for (const size of SIZES) {
        for (const view of VIEWS) {
          for (const combo of COMBOS) {
            const layout = resolveLinkLayout(combo, view, size, { density });
            if (layout.height == null) continue;
            const gap = view === "row" ? 0 : linkGap(density);
            expect(layout.height % GRID_UNIT).toBe(0);
            expect(gap % GRID_UNIT).toBe(0);
            expect(linkPitch(layout.height, gap) % GRID_UNIT).toBe(0);
          }
        }
      }
    }
  });

  it("keeps the representative row pitch on the unit grid", () => {
    for (const density of DENSITIES) {
      for (const size of SIZES) {
        const layout = resolveLinkLayout(
          ["favicon", "title", "tags"],
          "row",
          size,
          { density },
        );
        expect(layout.height).not.toBeNull();
        expect(linkPitch(layout.height!, 0) % GRID_UNIT).toBe(0);
      }
    }
    expect(DENSITY_LEVELS).toHaveLength(5);
  });

  it("never yields a fractional link count in a card's inner height", () => {
    for (const density of DENSITIES) {
      for (const size of SIZES) {
        for (const view of VIEWS) {
          const layout = resolveLinkLayout(ALL_FIELDS, view, size, { density });
          if (layout.height == null) continue;
          const gap = view === "row" ? 0 : linkGap(density);
          const padding = view === "row" ? 0 : cardLinkPadding(density);
          for (let available = 0; available <= 720; available += 7) {
            const fit = fitWholeRows(available, layout.height, gap, padding);
            expect(Number.isInteger(fit.rows)).toBe(true);
            expect(fit.rows).toBeGreaterThanOrEqual(0);
            expect(fit.height).toBeLessThanOrEqual(available);
            if (fit.rows > 0) {
              expect((fit.height - padding) / fit.pitch).toBe(fit.rows);
              expect(available - fit.height).toBeLessThan(fit.pitch);
            }
          }
        }
      }
    }
  });

  it("sizes a card viewport to whole rows and leaves only empty padding", () => {
    const layout = resolveLinkLayout(
      [...ALL_FIELDS],
      "card",
      "md",
      { width: 360, density: DEFAULT_DISPLAY_SETTINGS.size === "sm" ? 2 : 2 },
    );
    const gap = linkGap(2);
    const padding = cardLinkPadding(2);
    const fit = fitWholeRows(437, layout.height!, gap, padding);
    expect(fit.rows).toBeGreaterThan(0);
    expect(fit.height).toBe(padding + fit.rows * (layout.height! + gap));
    expect(437 - fit.height).toBeLessThan(layout.height! + gap);
  });

  it("fits whole rows on the real content-sized pitches of a multi-column lg tile grid", () => {
    const density = 2;
    const gap = linkGap(density);
    const padding = cardLinkPadding(density);
    const width = 900;
    const layout = resolveLinkLayout(["favicon", "title", "tags"], "card", "lg", { width, gap, density });
    expect(layout.kind).toBe("text");
    expect(layout.flow).toBe("grid");

    const columns = columnsFor(layout, width, gap);
    expect(columns).toBeGreaterThan(1);
    const columnWidth = (width - gap * (columns - 1)) / columns;
    const contents = Array.from({ length: 12 }, (_, i) => ({
      title: i === 4 ? "A considerably longer title that wraps onto another line" : `Link ${i}`,
      tagCount: 1 + (i % 4),
    }));
    const tileHeights = contents.map((content) => estimateTileHeight(layout, content, columnWidth));
    const rowHeights: number[] = [];
    for (let i = 0; i < tileHeights.length; i += columns) {
      rowHeights.push(Math.max(...tileHeights.slice(i, i + columns)));
    }

    // Content-sized rows are shorter than the fixed clamp height for short titles.
    expect(rowHeights.some((height) => height < layout.height!)).toBe(true);
    expect(rowHeights.some((height) => height === layout.height!)).toBe(true);

    const available = padding + rowHeights[0] + gap + rowHeights[1] + gap + Math.floor(rowHeights[2] / 2);
    const fit = fitWholeRows(available, rowHeights, gap, padding);
    const actualBoundary = padding + rowHeights.slice(0, 2).reduce((height, row) => height + linkPitch(row, gap), 0);

    expect(fit.rows).toBe(2);
    expect(fit.height).toBe(actualBoundary);
    expect(fit.height + linkPitch(rowHeights[2], gap)).toBeGreaterThan(available);
    // Using the fixed layout height would put the viewport inside the next row.
    expect(fitWholeRows(available, layout.height!, gap, padding).height).not.toBe(actualBoundary);
  });
});

describe("live density preview", () => {
  it("uses the pending slider value while settings are open", async () => {
    const { previewDensity } = await import("./grid-unit");
    expect(previewDensity(2, 4, true)).toBe(4);
    expect(previewDensity(2, 0, true)).toBe(0);
  });

  it("falls back to the persisted value once settings close", async () => {
    const { previewDensity } = await import("./grid-unit");
    expect(previewDensity(3, 1, false)).toBe(3);
    expect(previewDensity(undefined, 1, false)).toBe(2);
  });
});
