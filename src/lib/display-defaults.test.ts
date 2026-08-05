import { describe, it, expect } from "vitest";
import { DEFAULT_DISPLAY_SETTINGS, makeDefaultDisplay } from "./display-defaults";

describe("DEFAULT_DISPLAY_SETTINGS", () => {
  it("is a list view with sane show flags", () => {
    expect(DEFAULT_DISPLAY_SETTINGS.viewMode).toBe("list");
    expect(DEFAULT_DISPLAY_SETTINGS.showFavicon).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showTitle).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.showTags).toBe(true);
    expect(DEFAULT_DISPLAY_SETTINGS.size).toBe("sm");
  });

  it("returns a fresh object each call via factory", () => {
    const a = makeDefaultDisplay();
    const b = makeDefaultDisplay();
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });
});
