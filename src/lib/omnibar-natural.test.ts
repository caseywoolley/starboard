import { describe, it, expect } from "vitest";
import { parseNaturalLanguage, naturalTokens } from "./omnibar-natural";
import { parseInput } from "./omnibar-parser";
import { compileTokens } from "./omnibar-compiler";

const shape = (input: string) => parseNaturalLanguage(input).tokens.map(({ id: _id, ...t }) => t);

describe("parseNaturalLanguage", () => {
  it("leaves plain queries untouched", () => {
    expect(parseNaturalLanguage("tv show")).toEqual({ tokens: [], rest: "tv show" });
    expect(parseNaturalLanguage("The Rust Book")).toEqual({ tokens: [], rest: "The Rust Book" });
  });

  it("parses star ratings", () => {
    expect(shape("4+ stars")).toEqual([expect.objectContaining({ type: "rating-filter", min: 4 })]);
    expect(shape("at least 3 stars")[0]).toMatchObject({ type: "rating-filter", min: 3 });
    expect(shape("5 stars")[0]).toMatchObject({ type: "rating-filter", min: 5, max: 5 });
    expect(shape("rated 4+")[0]).toMatchObject({ type: "rating-filter", min: 4 });
    expect(shape("2-4 stars")[0]).toMatchObject({ type: "rating-filter", min: 2, max: 4 });
    expect(shape("unrated")[0]).toMatchObject({ type: "rating-filter", min: 0, max: 0 });
  });

  it("parses relative and absolute dates, scoped to the right field", () => {
    expect(shape("last week")[0]).toMatchObject({ type: "date-filter", dateField: "captured", label: "past week" });
    expect(shape("visited yesterday")[0]).toMatchObject({ type: "date-filter", dateField: "visited", label: "yesterday" });
    expect(shape("before 2024")[0]).toMatchObject({ type: "date-filter", before: "2023-12-31", label: "before 2024" });
    expect(shape("since 2023")[0]).toMatchObject({ after: "2023-01-01" });
    expect(shape("in 2022")[0]).toMatchObject({ after: "2022-01-01", before: "2022-12-31" });
    expect(shape("added in the last 3 days")[0]).toMatchObject({ dateField: "captured", label: "past 3 days" });
  });

  it("parses tags, negated tags and tag lists", () => {
    expect(shape("#react #design")).toEqual([
      expect.objectContaining({ type: "tag-filter", tags: ["react"], negated: false }),
      expect.objectContaining({ type: "tag-filter", tags: ["design"], negated: false }),
    ]);
    expect(shape("not #ai")[0]).toMatchObject({ type: "tag-filter", tags: ["ai"], negated: true });
    expect(shape("tagged music or video")[0]).toMatchObject({ type: "tag-filter", tags: ["music", "video"] });
  });

  it("parses domains, sorts, views, sources and visits", () => {
    expect(shape("from github.com")[0]).toMatchObject({ type: "text-search", field: "domain", value: "github.com" });
    expect(shape("www.youtube.com")[0]).toMatchObject({ field: "domain", value: "youtube.com" });
    expect(shape("sorted by rating")[0]).toMatchObject({ type: "sort", field: "rating", direction: "desc" });
    expect(shape("oldest first")[0]).toMatchObject({ type: "sort", field: "date_captured", direction: "asc" });
    expect(shape("most visited")[0]).toMatchObject({ type: "sort", field: "visit_count" });
    expect(shape("alphabetical")[0]).toMatchObject({ type: "sort", field: "title", direction: "asc" });
    expect(shape("as large masonry")).toEqual([
      expect.objectContaining({ type: "view-setting", setting: "viewMode", value: "masonry" }),
      expect.objectContaining({ type: "view-setting", setting: "size", value: "lg" }),
    ]);
    expect(shape("imported from reddit")[0]).toMatchObject({ type: "source-filter", sources: ["import_reddit"] });
    expect(shape("never visited")[0]).toMatchObject({ type: "numeric-range", field: "visit_count", min: 0, max: 0 });
  });

  it("splits a full sentence into pills in reading order and keeps the topic as text", () => {
    const { tokens, rest } = parseNaturalLanguage("React links rated 4+ from last week on github.com sorted by newest");
    expect(rest).toBe("React");
    expect(tokens.map((t) => t.type)).toEqual(["rating-filter", "date-filter", "text-search", "sort"]);
  });

  it("feeds Enter: parseInput turns a sentence into pills plus a text search", () => {
    const { tokens } = parseInput("rust 5 stars as cards", []);
    expect(tokens.map((t) => t.type)).toEqual(["rating-filter", "view-setting", "text-search"]);
    const { filters, display } = compileTokens(tokens);
    expect(filters.textQuery).toBe("rust");
    expect(display.viewMode).toBe("cards");
  });

  it("naturalTokens returns only structured pills when nothing is left", () => {
    expect(naturalTokens("4+ stars last month").every((t) => t.type !== "text-search")).toBe(true);
  });
});
