import { describe, it, expect } from "vitest";
import { compileTokens } from "./omnibar-compiler";
import { paramToToken, findParamByKey } from "./omnibar-parameters";
import type { OmnibarToken } from "@/types/omnibar";

function token(key: string, value: string): OmnibarToken {
  const p = findParamByKey(key);
  if (!p) throw new Error(`no param ${key}`);
  const t = paramToToken(p, value);
  if (!t) throw new Error(`could not build token for ${key}:${value}`);
  return t;
}

describe("compileTokens display elements", () => {
  it("uses defaults when there are no show/hide tokens", () => {
    const { display } = compileTokens([]);
    expect(display.showFavicon).toBe(true);
    expect(display.showTitle).toBe(true);
    expect(display.showDescription).toBe(false);
    expect(display.showRating).toBe(false);
  });

  it("show is additive from nothing — single element", () => {
    const { display } = compileTokens([token("show", "favicon")]);
    expect(display.showFavicon).toBe(true);
    // Everything else (incl. title, which is a default) is off.
    expect(display.showTitle).toBe(false);
    expect(display.showDescription).toBe(false);
    expect(display.showRating).toBe(false);
    expect(display.showDates).toBe(false);
    expect(display.showVisitCount).toBe(false);
    expect(display.showSource).toBe(false);
  });

  it("show accumulates across multiple show tokens", () => {
    const { display } = compileTokens([
      token("show", "favicon"),
      token("show", "title"),
    ]);
    expect(display.showFavicon).toBe(true);
    expect(display.showTitle).toBe(true);
    expect(display.showRating).toBe(false);
  });

  it("removing all show tokens restores defaults", () => {
    const { display } = compileTokens([]);
    expect(display.showFavicon).toBe(true);
    expect(display.showTitle).toBe(true);
  });

  it("hide is subtractive from defaults", () => {
    const { display } = compileTokens([token("hide", "title")]);
    // Default favicon stays on, title removed.
    expect(display.showFavicon).toBe(true);
    expect(display.showTitle).toBe(false);
  });

  it("hide subtracts from the show-set when shows are present", () => {
    const { display } = compileTokens([
      token("show", "favicon"),
      token("show", "title"),
      token("hide", "title"),
    ]);
    expect(display.showFavicon).toBe(true);
    expect(display.showTitle).toBe(false);
  });

  it("tags respond to show/hide rules", () => {
    // hide tags off the defaults (tags default on)
    expect(compileTokens([token("hide", "tags")]).display.showTags).toBe(false);

    // show tags => tags on, everything else off
    const shown = compileTokens([token("show", "tags")]).display;
    expect(shown.showTags).toBe(true);
    expect(shown.showFavicon).toBe(false);
    expect(shown.showTitle).toBe(false);

    // show favicon (no tags) => tags off because show starts from nothing
    expect(compileTokens([token("show", "favicon")]).display.showTags).toBe(false);
  });
});

describe("compileTokens field-specific text", () => {
  it("domain token compiles to a domain textFilter", () => {
    const p = findParamByKey("domain")!;
    const tok = paramToToken(p, "github.com")!;
    const { filters } = compileTokens([tok]);
    expect(filters.textFilters).toEqual([{ field: "domain", value: "github.com" }]);
    expect(filters.textQuery).toBeUndefined();
  });

  it("title/url/notes tokens compile to their own textFilters", () => {
    const toks = ["title", "url", "notes"].map((k) => {
      const p = findParamByKey(k)!;
      return paramToToken(p, "some value")!;
    });
    const { filters } = compileTokens(toks);
    expect(filters.textFilters).toEqual([
      { field: "title", value: "some value" },
      { field: "url", value: "some value" },
      { field: "notes", value: "some value" },
    ]);
    expect(filters.textQuery).toBeUndefined();
  });

  it("global text token still compiles to textQuery", () => {
    const { filters } = compileTokens([
      { type: "text-search", id: "t", field: "global", value: "foo bar", exact: false, negated: false },
    ]);
    expect(filters.textQuery).toBe("foo bar");
    expect(filters.textFilters).toBeUndefined();
  });
});

describe("compileTokens — tag AND/OR joins", () => {
  const tag = (id: string, tags: string[], extra: Partial<OmnibarToken> = {}) =>
    ({ type: "tag-filter", id, tags, negated: false, ...extra }) as OmnibarToken;

  it("ANDs separate tag pills by default", () => {
    const { filters } = compileTokens([tag("a", ["design"]), tag("b", ["ai"])]);
    expect(filters.tagGroups).toEqual([["design"], ["ai"]]);
  });

  it("ORs a pill joined to the tag pill before it", () => {
    const { filters } = compileTokens([
      tag("a", ["design"]),
      tag("b", ["ai"], { join: "or" }),
      tag("c", ["reading"]),
    ]);
    expect(filters.tagGroups).toEqual([["design", "ai"], ["reading"]]);
  });

  it("ignores a join when the previous pill is not an included tag", () => {
    const { filters } = compileTokens([
      tag("a", ["design"], { negated: true }),
      tag("b", ["ai"], { join: "or" }),
    ]);
    expect(filters.tagGroups).toBeUndefined();
    expect(filters.tags).toEqual(["ai"]);
  });

  it("joins across a view setting, which renders as a control rather than a pill", () => {
    const { filters } = compileTokens([
      tag("a", ["design"]),
      { type: "view-setting", id: "v", setting: "viewMode", value: "masonry" },
      tag("b", ["ai"], { join: "or" }),
    ]);
    expect(filters.tagGroups).toBeUndefined();
    expect(filters.tags).toEqual(["design", "ai"]);
  });

  it("leaves a single pill as the legacy any-of tag list", () => {
    const { filters } = compileTokens([tag("a", ["design", "ai"])]);
    expect(filters.tags).toEqual(["design", "ai"]);
    expect(filters.tagGroups).toBeUndefined();
  });
});
