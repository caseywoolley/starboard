import { describe, it, expect } from "vitest";
import { normalizeUrl } from "@/lib/normalize-url";
import { normalizeUrl as extensionNormalizeUrl } from "../../extension/lib/normalize-url.js";

const CASES: Array<[string, string | null]> = [
  ["https://www.Example.com/", "example.com"],
  ["http://example.com", "example.com"],
  ["https://example.com/a/b/?utm_source=x&b=2&a=1#section", "example.com/a/b?a=1&b=2"],
  ["https://example.com:443/x", "example.com/x"],
  ["http://localhost:3000/page", "localhost:3000/page"],
  ["https://news.ycombinator.com/item?id=1&fbclid=abc", "news.ycombinator.com/item?id=1"],
  ["chrome://extensions", null],
  ["javascript:alert(1)", null],
  ["not a url", null],
];

describe("normalizeUrl", () => {
  it.each(CASES)("%s", (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it("matches the extension's copy exactly", () => {
    for (const [input] of CASES) expect(extensionNormalizeUrl(input)).toBe(normalizeUrl(input));
  });
});
