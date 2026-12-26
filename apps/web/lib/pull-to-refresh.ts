/** Movement before the gesture takes over from normal page scrolling. */
export const PULL_START_THRESHOLD_PX = 10;

/** Pull distance at which releasing the finger triggers a refresh. */
export const PULL_TRIGGER_DISTANCE_PX = 64;

/** Maximum distance the indicator can be pulled down. */
export const PULL_MAX_DISTANCE_PX = 112;

/** Finger movement is damped so the indicator moves slower than the finger. */
export const PULL_RESISTANCE = 0.55;

/** Indicator hold distance while a refresh is in flight. */
export const PULL_REFRESH_HOLD_PX = 48;

export type PullPhase = "idle" | "pulling" | "armed" | "refreshing";

/**
 * A pull gesture can start only with one finger and only when the page is
 * already scrolled to the top. Otherwise the browser owns the touch.
 */
export function canStartPull(scrollY: number, touchCount: number): boolean {
  return touchCount === 1 && scrollY <= 0;
}

/** Damped distance for a downward finger movement. Negative movement is zero. */
export function pullDistance(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY <= 0) return 0;
  return Math.min(PULL_MAX_DISTANCE_PX, deltaY * PULL_RESISTANCE);
}

/** Progress from 0 to 1 towards the refresh threshold. */
export function pullProgress(distance: number): number {
  if (!Number.isFinite(distance) || distance <= 0) return 0;
  return Math.min(1, distance / PULL_TRIGGER_DISTANCE_PX);
}

export function pullPhase(distance: number, refreshing: boolean): PullPhase {
  if (refreshing) return "refreshing";
  if (distance >= PULL_TRIGGER_DISTANCE_PX) return "armed";
  if (distance > 0) return "pulling";
  return "idle";
}

/** Whether releasing at this distance should call onRefresh. */
export function shouldRefreshOnRelease(distance: number): boolean {
  return distance >= PULL_TRIGGER_DISTANCE_PX;
}

/** Accessible label for the indicator. Empty when the gesture is idle. */
export function pullLabel(phase: PullPhase): string {
  switch (phase) {
    case "pulling":
      return "Pull to refresh";
    case "armed":
      return "Release to refresh";
    case "refreshing":
      return "Refreshing…";
    case "idle":
      return "";
  }
}
