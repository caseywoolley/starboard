import { describe, it, expect } from "vitest";
import {
  ALL_FIELDS,
  resolveLinkLayout,
  placedFields,
  distributeMasonry,
  estimateTileHeight,
  layoutFromDisplay,
  rowColumns,
  type LinkField,
  type LinkLayout,
  type LinkSize,
  type LinkView,
} from "./link-layout";
import { DEFAULT_DISPLAY_SETTINGS } from "./display-defaults";

const VIEWS: LinkView[] = ["row", "card", "masonry"];
const SIZES: LinkSize[] = ["sm", "md", "lg"];

/** Every subset of the 10 fields (1024 combos). */
function* allCombos(): Generator<LinkField[]> {
  for (let mask = 0; mask < 1 << ALL_FIELDS.length; mask++) {
    yield ALL_FIELDS.filter((_, i) => mask & (1 << i));
  }
}

const TEXT = new Set<LinkField>(["title", "url", "description"]);
const META = new Set<LinkField>(["rating", "added", "visited", "visits", "source", "tags"]);

function eachLayout(fn: (l: LinkLayout, combo: LinkField[]) => void) {
  for (const combo of allCombos()) for (const v of VIEWS) for (const s of SIZES) fn(resolveLinkLayout(combo, v, s), combo);
}

describe("link layout rules — full matrix (1024 field combos × 3 views × 3 sizes)", () => {
  it("places every visible field exactly once and nothing hidden (R1)", () => {
    eachLayout((l, combo) => {
      const expected = combo.length === 0 ? ["favicon"] : combo;
      expect([...placedFields(l)].sort()).toEqual([...expected].sort());
    });
  });

  it("derives kind, flow and alignment from field roles only (R2–R4)", () => {
    eachLayout((l, combo) => {
      const hasText = combo.some((f) => TEXT.has(f));
      const hasMeta = combo.some((f) => META.has(f));
      expect(l.kind).toBe(hasText ? "text" : hasMeta ? "meta" : "glyph");
      if (l.kind === "glyph") {
        expect(l.flow).toBe("grid");
        expect(l.align).toBe("center");
        expect(l.lead?.placement).toBe("stack");
      }
      if (l.kind === "text") expect(l.align).toBe("start");
      if (l.view === "row" && l.kind !== "glyph") expect(l.flow).toBe("rows");
      if (l.view === "masonry" && l.kind === "text") expect(l.flow).toBe("columns");
      if (l.flow === "grid" && l.kind !== "text") expect(l.align).toBe("center");
    });
  });

  it("gives every virtualized item a fixed height that fits its lead and padding", () => {
    eachLayout((l) => {
      if (l.flow === "columns") {
        expect(l.height).toBeNull();
        return;
      }
      expect(l.height).toBeGreaterThan(0);
      expect(l.height!).toBeGreaterThanOrEqual((l.lead?.size ?? 0) + l.metrics.padV * 2);
    });
  });

  it("scales every metric up with size, never down (R8)", () => {
    for (const combo of allCombos()) {
      for (const v of VIEWS) {
        const [s, m, lg] = SIZES.map((size) => resolveLinkLayout(combo, v, size));
        for (const [a, b] of [[s, m], [m, lg]] as const) {
          expect(b.metrics.padV).toBeGreaterThanOrEqual(a.metrics.padV);
          expect(b.metrics.star).toBeGreaterThanOrEqual(a.metrics.star);
          expect(b.minWidth).toBeGreaterThanOrEqual(a.minWidth);
          const sameShape = a.lead?.placement === b.lead?.placement
            && a.meta?.placement === b.meta?.placement && a.meta?.lines === b.meta?.lines;
          if (a.height !== null && b.height !== null && sameShape) {
            expect(b.height).toBeGreaterThanOrEqual(a.height);
          }
        }
      }
    }
  });

  it("never shrinks an item by showing one more field of the same kind", () => {
    eachLayout((l, combo) => {
      if (l.height === null) return;
      for (const extra of ALL_FIELDS) {
        if (combo.includes(extra)) continue;
        const bigger = resolveLinkLayout([...combo, extra], l.view, l.size);
        if (bigger.kind !== l.kind || bigger.height === null) continue;
        if (bigger.lead?.placement !== l.lead?.placement) continue;
        expect(bigger.height).toBeGreaterThanOrEqual(l.height);
      }
    });
  });

  it("aligns row facts in fixed trailing columns only when there is text to lead the line", () => {
    eachLayout((l) => {
      if (l.flow !== "rows" || !l.meta) return;
      if (l.kind === "text") expect(["trailing", "below"]).toContain(l.meta.placement);
      else expect(l.meta.placement).toBe("inline");
    });
  });

  it("moves row facts under the title when trailing columns would starve it (R6)", () => {
    for (const combo of allCombos()) {
      if (!combo.some((f) => f === "title" || f === "url" || f === "description")) continue;
      for (const size of SIZES) {
        const narrow = resolveLinkLayout(combo, "row", size, { width: 260 });
        const wide = resolveLinkLayout(combo, "row", size, { width: 2000 });
        if (!wide.meta) continue;
        expect(wide.meta.placement).toBe("trailing");
        if (narrow.meta!.placement === "trailing") {
          const lead = narrow.lead ? narrow.lead.size + narrow.metrics.gap + 4 : 0;
          const cols = narrow.meta!.fields.reduce((w, f) => w + narrow.metrics.columns[f] + narrow.metrics.gap + 4, 0);
          const titleRoom = 260 - narrow.metrics.padH * 2 - lead - cols - 18 - (narrow.metrics.gap + 4);
          expect(titleRoom).toBeGreaterThanOrEqual(100);
        } else {
          expect(narrow.height!).toBeGreaterThan(wide.height! - 1);
        }
      }
    }
  });

  it("splits a card footer onto two lines only when one line can't hold it (R6)", () => {
    const fields: LinkField[] = ["title", "rating", "added", "visited", "visits", "source"];
    for (const size of SIZES) {
      const tight = resolveLinkLayout(fields, "card", size);
      const roomy = resolveLinkLayout(fields, "card", size, { width: 900, gap: 6 });
      expect(tight.meta!.lines).toBe(2);
      expect(roomy.itemWidth).toBeGreaterThan(tight.itemWidth);
      expect(tight.height!).toBeGreaterThan(resolveLinkLayout(["title", "rating"], "card", size).height!);
    }
    expect(resolveLinkLayout(["title", "added"], "card", "sm").meta!.lines).toBe(1);
  });

  it("text tiles keep the favicon on the title line at every size (R5); only masonry chips wrap (R7)", () => {
    eachLayout((l) => {
      if (l.flow !== "rows" && l.kind === "text" && l.lead) expect(l.lead.placement).toBe("inline");
      if (l.chips) expect(l.chips.wrap).toBe(l.flow === "columns");
    });
  });
});

describe("named combinations", () => {
  const cases: Array<[string, LinkField[]]> = [
    ["favicon only", ["favicon"]],
    ["favicon + name", ["favicon", "title"]],
    ["favicon + visited + rating", ["favicon", "visited", "rating"]],
    ["name + added", ["title", "added"]],
    ["everything", ALL_FIELDS],
  ];
  for (const [name, combo] of cases) {
    it(`${name}: stable shape across views and sizes`, () => {
      const shape = Object.fromEntries(
        VIEWS.flatMap((v) => SIZES.map((s) => {
          const l = resolveLinkLayout(combo, v, s);
          return [`${v}/${s}`, `${l.kind}:${l.flow}:${l.align}:${l.lead?.placement ?? "-"}:${l.meta?.placement ?? "-"}:${l.height ?? "auto"}`];
        })),
      );
      expect(shape).toMatchSnapshot();
    });
  }

  it("favicon only is a centered glyph tile in every view", () => {
    for (const v of VIEWS) for (const s of SIZES) {
      const l = resolveLinkLayout(["favicon"], v, s);
      expect([l.kind, l.flow, l.align]).toEqual(["glyph", "grid", "center"]);
    }
  });

  it("reads DisplaySettings, including the new url / visited fields", () => {
    const l = layoutFromDisplay({ ...DEFAULT_DISPLAY_SETTINGS, viewMode: "masonry", size: "lg", showUrl: true, showLastVisited: true });
    expect(l.view).toBe("masonry");
    expect(l.fields).toEqual(expect.arrayContaining(["url", "visited"]));
  });
});

describe("masonry", () => {
  it("tile height follows content length", () => {
    const l = resolveLinkLayout(["favicon", "title", "description", "tags"], "masonry", "md");
    const short = estimateTileHeight(l, { title: "Hi", description: "Short.", tagCount: 1 }, 220);
    const long = estimateTileHeight(l, { title: "A considerably longer title that wraps", description: "x".repeat(400), tagCount: 6 }, 220);
    expect(long).toBeGreaterThan(short);
  });

  it("places each item in the currently shortest column (order flows left→right)", () => {
    const cols = distributeMasonry(["a", "b", "c", "d", "e"], [100, 20, 20, 20, 20], 2, 0);
    expect(cols).toEqual([["a"], ["b", "c", "d", "e"]]);
    expect(distributeMasonry(["a", "b", "c"], [10, 10, 10], 3, 4)).toEqual([["a"], ["b"], ["c"]]);
  });
});

describe("row view columns", () => {
  const combos: LinkField[][] = [
    ["favicon", "title", "rating", "added", "visited", "visits"],
    ["favicon", "title", "tags", "rating", "added"],
    ["favicon", "rating", "added", "visits", "tags"],
    ["title", "url", "description", "tags", "rating", "added", "visited", "visits", "source"],
  ];
  for (const fields of combos) {
    for (const size of ["sm", "md", "lg"] as const) {
      it(`${fields.join("+")} @${size}: every column but the text column has a fixed width`, () => {
        for (const width of [360, 640, 1000]) {
          const layout = resolveLinkLayout(fields, "row", size, { width });
          const { template } = rowColumns(layout);
          const flexible = template.filter((c) => !/^\d+(\.\d+)?px$/.test(c));
          expect(flexible).toEqual(["minmax(0,1fr)"]);
          if (layout.meta?.placement === "trailing") {
            for (const f of layout.meta.fields) expect(template).toContain(`${layout.metrics.columns[f]}px`);
          }
        }
      });
    }
  }
});

describe("star sizes", () => {
  it("today's large is the new small, and sizes grow from there", () => {
    const star = (size: "sm" | "md" | "lg") => resolveLinkLayout(["rating"], "row", size).metrics.star;
    expect(star("sm")).toBe(15);
    expect(star("md")).toBeGreaterThan(star("sm"));
    expect(star("lg")).toBeGreaterThan(star("md"));
  });
});
