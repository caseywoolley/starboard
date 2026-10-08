import { describe, it, expect } from "vitest";
import {
  appearanceSavePayload,
  effectiveAppearance,
  getDashboards,
  sanitizeAppearance,
  sanitizeDashboards,
  type DashboardAppearance,
} from "./dashboards";
import { snapOverlay, isSwatch } from "@/components/background-picker";

const look: DashboardAppearance = {
  backgroundImage: "https://example.com/bg.jpg",
  backgroundOverlayOpacity: 40,
  backgroundBlur: 8,
  backgroundTintColor: "#ff8800",
  backgroundTintStrength: 30,
  theme: "glass-light",
  glassOpacity: 60,
  glassBlur: 12,
  glassShadow: 20,
};

describe("per-dashboard appearance", () => {
  it("inherits the global look when a page has no override", () => {
    const global = { ...look, theme: "glass-dark", backgroundImage: "https://example.com/global.jpg" };
    expect(effectiveAppearance(global, { id: "a", name: "A" })).toMatchObject({ backgroundImage: "https://example.com/global.jpg", theme: "glass-dark" });
    expect(effectiveAppearance(global, { id: "b", name: "B", appearance: look })).toEqual(look);
  });

  it("clamps and validates untrusted values", () => {
    const a = sanitizeAppearance({ backgroundOverlayOpacity: 500, backgroundBlur: -3, glassOpacity: 5, backgroundTintColor: "red; drop", theme: "neon" })!;
    expect(a.backgroundOverlayOpacity).toBe(100);
    expect(a.backgroundBlur).toBe(0);
    expect(a.glassOpacity).toBe(20);
    expect(a.backgroundTintColor).toBeNull();
    expect(a.theme).toBe("glass-dark");
    expect(sanitizeAppearance("nope")).toBeUndefined();
    expect(sanitizeAppearance(null)).toBeUndefined();
  });

  it("keeps a page's appearance through the page-list sanitizer and getDashboards", () => {
    const pages = sanitizeDashboards([{ id: "a", name: " A ", appearance: look }, { id: "b", name: "B", appearance: 7 }, { nope: 1 }]);
    expect(pages).toEqual([{ id: "a", name: "A", appearance: look }, { id: "b", name: "B" }]);
    expect(getDashboards({ dashboards: [{ id: "a", name: "A", appearance: look }] })[0].appearance).toEqual(look);
  });

  it("saves a page override only on that page", () => {
    const dashboards = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    const payload = appearanceSavePayload("dashboard", look, dashboards, "b");
    expect(payload).toEqual({ dashboards: [{ id: "a", name: "A" }, { id: "b", name: "B", appearance: look }] });
  });

  it("saving globally updates shared fields and drops the active page's override", () => {
    const dashboards = [{ id: "a", name: "A", appearance: look }, { id: "b", name: "B", appearance: look }];
    const payload = appearanceSavePayload("global", { ...look, glassBlur: 30 }, dashboards, "a");
    expect(payload.glassBlur).toBe(30);
    expect(payload.dashboards).toEqual([{ id: "a", name: "A" }, { id: "b", name: "B", appearance: look }]);
    // No override on the active page → the page list isn't touched.
    expect(appearanceSavePayload("global", look, [{ id: "a", name: "A" }], "a").dashboards).toBeUndefined();
  });
});

describe("background picker helpers", () => {
  it("snaps darkness/lightness near zero to exactly zero", () => {
    expect(snapOverlay(2)).toBe(0);
    expect(snapOverlay(-3)).toBe(0);
    expect(snapOverlay(4)).toBe(4);
    expect(snapOverlay(-60)).toBe(-60);
  });
  it("tells preset swatches from custom colors", () => {
    expect(isSwatch("#3B82F6")).toBe(true);
    expect(isSwatch("#123456")).toBe(false);
    expect(isSwatch(null)).toBe(false);
  });
});
