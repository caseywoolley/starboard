import { describe, it, expect } from "vitest";
import { __test_settingsToData as settingsToData } from "@/lib/starboard-context";

describe("settingsToData", () => {
  it("carries backgroundBlur", () => {
    const out = settingsToData({
      id: "s1",
      backgroundImage: null,
      backgroundOverlayOpacity: 0,
      backgroundBlur: 12,
      theme: "glass-dark",
      glassOpacity: 75,
      glassBlur: 20,
      glassShadow: 30,
    });
    expect(out?.backgroundBlur).toBe(12);
  });

  it("defaults backgroundBlur to 0 when absent", () => {
    const out = settingsToData({
      id: "s2",
      backgroundImage: null,
      backgroundOverlayOpacity: 0,
      backgroundBlur: undefined as unknown as number,
      theme: "glass-dark",
      glassOpacity: 75,
      glassBlur: 20,
      glassShadow: 30,
    });
    expect(out?.backgroundBlur).toBe(0);
  });
});
