import { describe, it, expect } from "vitest";
import { parseInput } from "./omnibar-parser";

describe("parseInput", () => {
  it("plain text becomes a global text-search token", () => {
    const { tokens, remainingText } = parseInput("hello world", []);
    expect(remainingText).toBe("");
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({ type: "text-search", field: "global", value: "hello world" });
  });

  it("tag:react shorthand becomes a tag-filter", () => {
    const { tokens } = parseInput("tag:react", []);
    expect(tokens[0]).toMatchObject({ type: "tag-filter", tags: ["react"] });
  });

  it("domain:github.com shorthand becomes a text-search domain token", () => {
    const { tokens } = parseInput("domain:github.com", []);
    expect(tokens[0]).toMatchObject({ type: "text-search", field: "domain", value: "github.com" });
  });

  it("size:lg shorthand becomes a view-setting", () => {
    const { tokens } = parseInput("size:lg", []);
    expect(tokens[0]).toMatchObject({ type: "view-setting", setting: "size", value: "lg" });
  });

  it("unknown:thing falls through to global text", () => {
    const { tokens } = parseInput("unknown:thing", []);
    expect(tokens[0]).toMatchObject({ type: "text-search", field: "global", value: "unknown:thing" });
  });

  it("appends to existing tokens", () => {
    const existing = parseInput("tag:react", []).tokens;
    const { tokens } = parseInput("hello", existing);
    expect(tokens).toHaveLength(2);
  });
});
