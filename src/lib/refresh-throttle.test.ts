import { describe, it, expect } from "vitest";
import { createRefreshThrottle } from "./refresh-throttle";

describe("createRefreshThrottle", () => {
  it("allows the first refresh immediately", () => {
    const t = createRefreshThrottle(15_000);
    expect(t.canRefresh(0)).toBe(true);
  });

  it("blocks while a refresh is in flight", () => {
    const t = createRefreshThrottle(15_000);
    expect(t.canRefresh(1_000)).toBe(true);
    t.noteStarted(1_000);
    expect(t.canRefresh(20_000)).toBe(false);
    t.noteFinished();
    expect(t.canRefresh(20_000)).toBe(true);
  });

  it("blocks until the min interval has elapsed since the last start", () => {
    const t = createRefreshThrottle(15_000);
    t.noteStarted(1_000);
    t.noteFinished();
    expect(t.canRefresh(2_000)).toBe(false);
    expect(t.canRefresh(16_000)).toBe(true);
  });
});
