import { describe, it, expect } from "vitest";
import { paramToToken, tokenToParam, findParamByKey } from "./omnibar-parameters";

function param(key: string) {
  const p = findParamByKey(key);
  if (!p) throw new Error(`no param ${key}`);
  return p;
}

describe("paramToToken", () => {
  it("show -> display-elements (not negated)", () => {
    const t = paramToToken(param("show"), "favicon, title");
    expect(t).toMatchObject({ type: "display-elements", elements: ["favicon", "title"], negated: false, only: false });
  });

  it("hide -> display-elements (negated)", () => {
    const t = paramToToken(param("hide"), "rating");
    expect(t).toMatchObject({ type: "display-elements", elements: ["rating"], negated: true });
  });

  it("show all -> elements includes all", () => {
    const t = paramToToken(param("show"), "all");
    expect(t).toMatchObject({ type: "display-elements", elements: ["all"] });
  });

  it("sort -> sort token desc by default with mapped field", () => {
    const t = paramToToken(param("sort"), "visits");
    expect(t).toMatchObject({ type: "sort", field: "visit_count", direction: "desc" });
  });

  it("view grid -> viewMode cards", () => {
    const t = paramToToken(param("view"), "grid");
    expect(t).toMatchObject({ type: "view-setting", setting: "viewMode", value: "cards" });
  });

  it("size -> view-setting size", () => {
    const t = paramToToken(param("size"), "lg");
    expect(t).toMatchObject({ type: "view-setting", setting: "size", value: "lg" });
  });

  it("source multi -> source-filter", () => {
    const t = paramToToken(param("source"), "manual, api");
    expect(t).toMatchObject({ type: "source-filter", sources: ["manual", "api"], negated: false });
  });

  it("tag multi -> tag-filter", () => {
    const t = paramToToken(param("tag"), "react, ai");
    expect(t).toMatchObject({ type: "tag-filter", tags: ["react", "ai"], negated: false });
  });

  it("domain -> text-search field domain", () => {
    const t = paramToToken(param("domain"), "github.com");
    expect(t).toMatchObject({ type: "text-search", field: "domain", value: "github.com" });
  });

  it("added last week -> date-filter captured with after", () => {
    const t = paramToToken(param("added"), "last week");
    expect(t).toMatchObject({ type: "date-filter", dateField: "captured" });
    expect((t as any).after).toBeTruthy();
  });

  it("visits 5+ -> numeric-range min 5", () => {
    const t = paramToToken(param("visits"), "5+");
    expect(t).toMatchObject({ type: "numeric-range", field: "visit_count", min: 5 });
  });

  it("returns null for empty value", () => {
    expect(paramToToken(param("tag"), "  ")).toBeNull();
  });

  it("returns null for restricted enum with invalid value", () => {
    expect(paramToToken(param("size"), "huge")).toBeNull();
  });
});

describe("tokenToParam round-trip", () => {
  it("tag round-trips", () => {
    const t = paramToToken(param("tag"), "react, ai");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "tag", value: "react, ai" });
  });

  it("sort round-trips to mapped value", () => {
    const t = paramToToken(param("sort"), "visits");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "sort", value: "visits" });
  });

  it("view cards round-trips to cards", () => {
    const t = paramToToken(param("view"), "cards");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "view", value: "cards" });
  });

  it("show round-trips", () => {
    const t = paramToToken(param("show"), "favicon, title");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "show", value: "favicon, title" });
  });
});

describe("rating param", () => {
  it("rating param builds a rating-filter token with a min", () => {
    const p = findParamByKey("rating");
    expect(p).toBeTruthy();
    const tok = paramToToken(p!, "4+") as any;
    expect(tok.type).toBe("rating-filter");
    expect(tok.min).toBe(4);
    expect(tok.facetName).toBe("rating");
  });

  it("rating token round-trips back to key/value", () => {
    const p = findParamByKey("rating")!;
    const tok = paramToToken(p, "3+")!;
    expect(tokenToParam(tok)).toEqual({ key: "rating", value: "3+" });
  });
});

describe("last_visited sort", () => {
  it("sort visited maps to last_visited", () => {
    const p = findParamByKey("sort")!;
    const tok = paramToToken(p, "visited") as any;
    expect(tok.field).toBe("last_visited");
  });
});
