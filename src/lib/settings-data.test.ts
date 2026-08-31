import { describe, it, expect } from "vitest";
import {
  __test_settingsToData as settingsToData,
  __test_mergeSettings as mergeSettings,
  __test_isDefaultSettings as isDefaultSettings,
} from "@/lib/starboard-context";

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

function customized(over: Partial<Record<string, unknown>> = {}): any {
  return {
    id: "local",
    backgroundImage: null,
    backgroundOverlayOpacity: 0,
    backgroundBlur: 0,
    theme: "glass-dark",
    glassOpacity: 75,
    glassBlur: 20,
    glassShadow: 30,
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

describe("isDefaultSettings", () => {
  it("is true for a fresh/skeleton row", () => {
    expect(isDefaultSettings(customized())).toBe(true);
  });

  it("is false when the theme is customized", () => {
    expect(isDefaultSettings(customized({ theme: "glass-light" }))).toBe(false);
  });
});

describe("mergeSettings", () => {
  it("returns the only present row when the other is null", () => {
    const l = customized({ theme: "glass-light" });
    expect(mergeSettings(l, null)).toBe(l);
    const s = customized({ theme: "glass-light", id: "server" });
    expect(mergeSettings(null, s)).toBe(s);
    expect(mergeSettings(null, null)).toBe(null);
  });

  it("never lets a default server row clobber customized local", () => {
    const local = customized({ theme: "glass-light", id: "local" });
    const server = customized({ id: "server", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(mergeSettings(local, server)).toBe(local);
  });

  it("lets a customized server row override a default local row", () => {
    const local = customized({ id: "local" });
    const server = customized({ theme: "glass-light", id: "server", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(mergeSettings(local, server)).toBe(server);
  });

  it("uses LWW when both rows are customized", () => {
    const local = customized({ theme: "glass-light", id: "local", updatedAt: "2026-01-01T00:00:00.000Z" });
    const newerServer = customized({ glassOpacity: 80, id: "server", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(mergeSettings(local, newerServer)).toBe(newerServer);

    const newerLocal = customized({ theme: "glass-light", id: "local", updatedAt: "2026-03-01T00:00:00.000Z" });
    const olderServer = customized({ glassOpacity: 80, id: "server", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(mergeSettings(newerLocal, olderServer)).toBe(newerLocal);
  });

  it("prefers local on ties between customized rows", () => {
    const local = customized({ theme: "glass-light", id: "local", updatedAt: "2026-02-01T00:00:00.000Z" });
    const server = customized({ glassOpacity: 80, id: "server", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(mergeSettings(local, server)).toBe(local);
  });

  it("prefers a local row with no updatedAt over a younger default server row", () => {
    const local = customized({ theme: "glass-light", id: "local", updatedAt: undefined });
    const server = customized({ id: "server", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(mergeSettings(local, server)).toBe(local);
  });
});

