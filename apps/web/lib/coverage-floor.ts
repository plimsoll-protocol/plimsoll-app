import { listWatched } from "./watchlist";

export interface FloorAlert {
  thresholdBps: number;
  currentBps: number;
  breachBps: number;
}

/** Returns a FloorAlert if the asset's current coverage is below the watched threshold. */
export function floorAlert(sac: string, currentBps: number | undefined): FloorAlert | null {
  if (currentBps == null) return null;
  const watched = listWatched().find((w) => w.sac === sac);
  if (!watched) return null;
  if (currentBps >= watched.thresholdBps) return null;
  return {
    thresholdBps: watched.thresholdBps,
    currentBps,
    breachBps: watched.thresholdBps - currentBps,
  };
}

/** Human-readable description of the floor breach. */
export function floorBreachText(alert: FloorAlert): string {
  const current = (alert.currentBps / 100).toFixed(2);
  const floor = (alert.thresholdBps / 100).toFixed(2);
  const breach = (alert.breachBps / 100).toFixed(2);
  return `${current}% — ${breach} pp below your ${floor}% floor`;
}
