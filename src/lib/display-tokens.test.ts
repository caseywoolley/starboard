import { describe, it, expect } from "vitest";
import type { OmnibarToken } from "@/types/omnibar";
import { compileTokens } from "@/lib/omnibar-compiler";
import { DEFAULT_SORT, currentSort, isDisplayControlToken, shownElements, withShownElements, withSort, SHOW_FIELDS } from "@/lib/display-tokens";

const tag: OmnibarToken = { type: "tag-filter", id: "t", tags: ["dev"], negated: false };

describe("sort menu tokens", () => {
  it("defaults to newest added first", () => {
    expect(currentSort([tag])).toEqual(DEFAULT_SORT);
  });

  it("replaces every sort token with one, which the compiler applies", () => {
    const tokens = withSort(
      [tag, { type: "sort", id: "a", field: "rating", direction: "desc" }, { type: "sort", id: "b", field: "title", direction: "asc" }],
      { field: "visit_count", direction: "asc" },
    );
    expect(tokens.filter((t) => t.type === "sort")).toHaveLength(1);
    expect(currentSort(tokens)).toEqual({ field: "visit_count", direction: "asc" });
    expect(compileTokens(tokens).filters.sort).toEqual({ field: "visit_count", direction: "asc" });
  });

  it("keeps sort out of the pill row like view and show", () => {
    expect(isDisplayControlToken({ type: "sort", id: "s", field: "title", direction: "asc" })).toBe(true);
    expect(isDisplayControlToken(tag)).toBe(false);
  });
});

describe("show menu tokens", () => {
  it("show none leaves only the favicon, which reads as not-all-shown", () => {
    const all = compileTokens(withShownElements([], SHOW_FIELDS.map((f) => f.element))).display;
    expect(shownElements(all)).toHaveLength(SHOW_FIELDS.length);
    const none = compileTokens(withShownElements([], [])).display;
    expect(shownElements(none)).toEqual(["favicon"]);
  });
});
