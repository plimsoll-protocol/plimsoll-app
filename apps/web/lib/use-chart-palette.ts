"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  CHART_PALETTE_STORAGE_KEY,
  DEFAULT_CHART_PALETTE,
  applyChartPalette,
  getStoredChartPalette,
  setStoredChartPalette,
  type ChartPalette,
} from "./chart-palette";

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== CHART_PALETTE_STORAGE_KEY) return;
    notify();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): ChartPalette {
  return getStoredChartPalette();
}

function getServerSnapshot(): ChartPalette {
  return DEFAULT_CHART_PALETTE;
}

/**
 * The current palette and a setter that saves it and applies it at once.
 * Starts at the default to avoid an SSR mismatch, then follows storage. A
 * change in another tab is picked up by the `storage` event.
 */
export function useChartPaletteSetting(): [ChartPalette, (palette: ChartPalette) => void] {
  const palette = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  // Keep <html> in step with the choice even if the inline head script did not run.
  useEffect(() => {
    applyChartPalette(palette);
  }, [palette]);

  const setPalette = useCallback((next: ChartPalette) => {
    setStoredChartPalette(next);
    applyChartPalette(next);
    notify();
  }, []);

  return [palette, setPalette];
}
