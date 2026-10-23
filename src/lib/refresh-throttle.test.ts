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

import { AWAY_REFRESH_MS, createAwayTracker } from "./refresh-throttle";

describe("createAwayTracker", () => {
  it("does not refresh a tab that was never away", () => {
    const t = createAwayTracker();
    expect(t.noteReturn(1_000_000)).toBe(false);
  });

  it("ignores a quick tab flip (< 2 min)", () => {
    const t = createAwayTracker();
    t.noteAway(0);
    expect(t.noteReturn(AWAY_REFRESH_MS - 1)).toBe(false);
  });

  it("refreshes after being away at least 2 minutes, exactly once", () => {
    const t = createAwayTracker();
    t.noteAway(0);
    expect(t.noteReturn(AWAY_REFRESH_MS)).toBe(true);
    expect(t.noteReturn(AWAY_REFRESH_MS + 1)).toBe(false);
  });

  it("keeps the earliest away time when blur and hidden both fire", () => {
    const t = createAwayTracker();
    t.noteAway(0);
    t.noteAway(100_000);
    expect(t.noteReturn(AWAY_REFRESH_MS)).toBe(true);
  });
});
