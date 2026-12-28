/**
 * Browser-local asset watchlist stored in localStorage.
 *
 * Each watched asset has a threshold (BPS). When coverage is checked and falls
 * below the threshold, the browser Notification API fires an alert. The module
 * never throws: a missing or blocked localStorage / Notification API degrades
 * silently — the page works, it just does not persist or alert.
 */

import type { CoverageStatus } from "@plimsoll/sdk";
import { touchPreferences } from "./preference-events";

export interface WatchedAsset {
  sac: string;
  code: string;
  /** BPS below which a notification is fired (default 10 000). */
  thresholdBps: number;
  addedAt: number;
}

/** True only when a previously non-under reading newly becomes under-backed. */
export function coverageDroppedBelow(
  previous: CoverageStatus | null | undefined,
  current: CoverageStatus,
): boolean {
  return previous != null && previous !== "under" && current === "under";
}

const STORAGE_KEY = "plimsoll:watchlist:v1";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStore(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function readStore(storage: StorageLike | null): WatchedAsset[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isWatchedAsset);
  } catch {
    return [];
  }
}

export function isWatchedAsset(v: unknown): v is WatchedAsset {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.sac === "string" &&
    typeof o.code === "string" &&
    typeof o.thresholdBps === "number" &&
    Number.isFinite(o.thresholdBps) &&
    typeof o.addedAt === "number" &&
    Number.isFinite(o.addedAt)
  );
}

function writeStore(storage: StorageLike | null, items: WatchedAsset[]): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full or blocked: silently skip.
  }
}

/** All watched assets for this browser. */
export function listWatched(storage: StorageLike | null = defaultStore()): WatchedAsset[] {
  return readStore(storage);
}

/** True when the SAC address is on the watchlist. */
export function isWatching(sac: string, storage: StorageLike | null = defaultStore()): boolean {
  return readStore(storage).some((w) => w.sac === sac);
}

/** Add an asset to the watchlist; replaces any existing entry for that SAC. */
export function addWatch(
  asset: Omit<WatchedAsset, "addedAt">,
  storage: StorageLike | null = defaultStore(),
): void {
  const current = readStore(storage).filter((w) => w.sac !== asset.sac);
  writeStore(storage, [...current, { ...asset, addedAt: Date.now() }]);
  touchPreferences(Date.now(), storage);
}

/** Remove an asset from the watchlist. */
export function removeWatch(sac: string, storage: StorageLike | null = defaultStore()): void {
  writeStore(
    storage,
    readStore(storage).filter((w) => w.sac !== sac),
  );
  touchPreferences(Date.now(), storage);
}

/** Replace the whole watchlist, for applying synced preferences. */
export function replaceWatchlist(
  items: readonly WatchedAsset[],
  storage: StorageLike | null = defaultStore(),
): void {
  writeStore(storage, items.filter(isWatchedAsset));
}

// ---- Notification API -------------------------------------------------------

/** Request Notification permission; resolves to whether permission was granted. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    const result = await Notification.requestPermission();
    return result === "granted";
  } catch {
    return false;
  }
}

/** Current browser notification permission state. */
export function notificationPermission(): NotificationPermission | "unavailable" {
  if (typeof Notification === "undefined") return "unavailable";
  return Notification.permission;
}

/**
 * Fire a browser notification when coverage has dropped below the threshold
 * for a watched asset.
 *
 * Does nothing when:
 * - Notification permission is not granted
 * - The status is "covered", "unknown", or "stale" (not conclusively under)
 * - The asset is not on the watchlist or its threshold is not exceeded
 */
export function notifyIfUnder(
  sac: string,
  code: string,
  bps: number | null | undefined,
  status: CoverageStatus,
): void {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  // A personal threshold above 100% must alert while status is still
  // "covered", so the bps-vs-threshold check below is the gate. Unknown or
  // stale readings never alert.
  if (status === "unknown" || status === "stale") return;
  if (bps == null) return;

  const watched = readStore(defaultStore()).find((w) => w.sac === sac);
  if (!watched) return;
  if (bps >= watched.thresholdBps) return;

  try {
    new Notification(`${code} coverage alert`, {
      body: `${code} coverage is ${(bps / 100).toFixed(2)}% — below your ${(watched.thresholdBps / 100).toFixed(2)}% threshold.`,
      tag: `plimsoll-coverage-${sac}`,
      icon: "/icon.svg",
    });
  } catch {
    // Notification constructor can throw if the browser rate-limits it.
  }
}

/** Preset alert thresholds offered in the configurator, in bps. */
export const THRESHOLD_PRESETS_BPS = [9_000, 9_500, 10_000, 10_500] as const;

/**
 * Parse a percent string ("97.5") into integer bps without floats.
 * Range 0–1000% (0–100_000 bps), at most two decimals (= 1 bp resolution).
 */
export function parseThresholdPct(value: string): number {
  const clean = value.trim().replace(/%$/, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
    throw new Error("Enter a percentage with at most two decimals, e.g. 97.5.");
  }
  const [whole = "0", frac = ""] = clean.split(".");
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (bps > 100_000) throw new Error("Threshold cannot exceed 1000%.");
  return bps;
}

export function thresholdPctLabel(bps: number): string {
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}

/** Current threshold for a SAC, or null when not watched. */
export function watchThreshold(sac: string): number | null {
  return readStore(defaultStore()).find((w) => w.sac === sac)?.thresholdBps ?? null;
}

/** Set (or create) the personal alert threshold for one asset. */
export function setWatchThreshold(sac: string, code: string, thresholdBps: number): void {
  if (!Number.isInteger(thresholdBps) || thresholdBps < 0 || thresholdBps > 100_000) {
    throw new RangeError("thresholdBps must be an integer between 0 and 100000");
  }
  addWatch({ sac, code, thresholdBps });
}
