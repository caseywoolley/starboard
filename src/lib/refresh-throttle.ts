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
