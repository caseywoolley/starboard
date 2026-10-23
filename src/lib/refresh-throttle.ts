/**
 * Single-flight + min-interval gate for background refresh jobs (e.g. the
 * live /api/preload refresh). A refresh is allowed only when no other one is in
 * flight and enough time has passed since the last one started.
 */
export interface RefreshThrottle {
  canRefresh(now?: number): boolean;
  noteStarted(now?: number): void;
  noteFinished(): void;
}

export function createRefreshThrottle(minIntervalMs: number): RefreshThrottle {
  let lastRunAt = -Infinity;
  let inFlight = false;
  return {
    canRefresh(now = Date.now()) {
      return !inFlight && now - lastRunAt >= minIntervalMs;
    },
    noteStarted(now = Date.now()) {
      lastRunAt = now;
      inFlight = true;
    },
    noteFinished() {
      inFlight = false;
    },
  };
}

/** A tab must have been hidden/blurred at least this long before a return to it
 *  triggers a (cheap) update check. There is no polling while it stays open. */
export const AWAY_REFRESH_MS = 2 * 60_000;

export interface AwayTracker {
  /** The tab was hidden or the window lost focus. Keeps the earliest time. */
  noteAway(now?: number): void;
  /** The tab is visible/focused again. True when the away spell was long
   *  enough to warrant a refresh; always ends the away spell. */
  noteReturn(now?: number): boolean;
}

export function createAwayTracker(minAwayMs: number = AWAY_REFRESH_MS): AwayTracker {
  let awayAt: number | null = null;
  return {
    noteAway(now = Date.now()) {
      if (awayAt === null) awayAt = now;
    },
    noteReturn(now = Date.now()) {
      const was = awayAt;
      awayAt = null;
      return was !== null && now - was >= minAwayMs;
    },
  };
}
