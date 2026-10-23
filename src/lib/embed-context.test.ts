// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { isNewTabContext } from "@/lib/embed-context";

const originalTop = window.top;

afterEach(() => {
  Object.defineProperty(window, "top", { value: originalTop, configurable: true });
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

describe("isNewTabContext", () => {
  it("returns false at the top level", () => {
    expect(isNewTabContext()).toBe(false);
  });

  it("returns true when framed", () => {
    Object.defineProperty(window, "top", { value: {} as Window, configurable: true });
    expect(isNewTabContext()).toBe(true);
  });

  it("returns true with ?newtab=1 and remembers it", () => {
    window.history.replaceState({}, "", "/?newtab=1");

    expect(isNewTabContext()).toBe(true);
    expect(window.sessionStorage.getItem("sb:newtab")).toBe("1");

    window.history.replaceState({}, "", "/");
    expect(isNewTabContext()).toBe(true);
  });
});
