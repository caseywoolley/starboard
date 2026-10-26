import { describe, it, expect } from "vitest";
import { nextCopyName, duplicateCollection } from "./collection-duplicate";
import { DEFAULT_DISPLAY_SETTINGS } from "./display-defaults";
import type { OmnibarToken } from "@/types/omnibar";

const TOKENS: OmnibarToken[] = [
  { type: "text-search", id: "t1", field: "global", value: "react", exact: false, negated: false },
];

const original = {
  id: "col-1",
  name: "Reading",
  filterRules: { tags: ["deep-work"], textQuery: "react" },
  displaySettings: DEFAULT_DISPLAY_SETTINGS,
  omnibarTokens: TOKENS,
  description: "Long reads",
  dashboardId: "page-2",
  layoutPosition: { x: 1, y: 2, w: 6, h: 5 },
};

describe("collection duplication", () => {
  it("appends 'copy' and increments when taken", () => {
    expect(nextCopyName("Reading", [])).toBe("Reading copy");
    expect(nextCopyName("Reading", ["Reading copy"])).toBe("Reading copy 2");
    expect(nextCopyName("Reading", ["Reading copy", "Reading copy 2"])).toBe("Reading copy 3");
  });

  it("gives the copy a new id", () => {
    const copy = duplicateCollection(original);
    expect(copy.id).toBeTruthy();
    expect(copy.id).not.toBe(original.id);
    expect(duplicateCollection(original, { id: "copy-1" }).id).toBe("copy-1");
  });

  it("keeps the copy on the same page", () => {
    expect(duplicateCollection(original).dashboardId).toBe(original.dashboardId);
    expect(duplicateCollection({ ...original, dashboardId: null }).dashboardId).toBeNull();
  });

  it("names the copy after the original", () => {
    expect(duplicateCollection(original).name).toBe("Reading copy");
    expect(duplicateCollection(original, { existingNames: ["Reading copy"] }).name).toBe("Reading copy 2");
  });

  it("copies the links (filters) and view settings", () => {
    const copy = duplicateCollection(original);
    expect(copy.filterRules).toEqual(original.filterRules);
    expect(copy.filterRules).not.toBe(original.filterRules);
    expect(copy.displaySettings).toEqual(original.displaySettings);
    expect(copy.omnibarTokens).toEqual(original.omnibarTokens);
    expect(copy.description).toBe(original.description);
  });

  it("accepts JSON-encoded filters and a new spot on the page", () => {
    const copy = duplicateCollection(
      { ...original, filterRules: JSON.stringify(original.filterRules), displaySettings: JSON.stringify(original.displaySettings) },
      { layoutPosition: { x: 7, y: 0, w: 6, h: 5 } },
    );
    expect(copy.filterRules).toEqual(original.filterRules);
    expect(copy.displaySettings).toEqual(original.displaySettings);
    expect(copy.layoutPosition).toEqual({ x: 7, y: 0, w: 6, h: 5 });
  });
});
