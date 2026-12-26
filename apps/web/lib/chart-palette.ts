/**
 * Chart colours are picked in Settings and stored in the browser. The charts
 * read CSS variables, so applying the choice means setting one attribute on
 * <html>; the palette itself lives in globals.css.
 */
export type ChartPalette = "default" | "colorblind";

export const CHART_PALETTE_STORAGE_KEY = "plimsoll:chart-palette";
export const DEFAULT_CHART_PALETTE: ChartPalette = "default";

export interface ChartPaletteOption {
  value: ChartPalette;
  label: string;
  description: string;
}

export const CHART_PALETTE_OPTIONS: readonly ChartPaletteOption[] = [
  {
    value: "default",
    label: "Default",
    description: "The site's own hues: blue, red, green, purple and gold. Each series is distinct.",
  },
  {
    value: "colorblind",
    label: "Color-blind friendly",
    description:
      "Okabe–Ito colours, chosen to stay distinct for people with common colour-vision differences.",
  },
];

/** A stored value, or null when it is missing or not a palette we know. */
export function parseChartPalette(value: string | null | undefined): ChartPalette | null {
  return value === "default" || value === "colorblind" ? value : null;
}

/** The saved palette, or the default when nothing usable is stored. */
export function getStoredChartPalette(
  storage?: Pick<Storage, "getItem">,
): ChartPalette {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!store) return DEFAULT_CHART_PALETTE;
    return parseChartPalette(store.getItem(CHART_PALETTE_STORAGE_KEY)) ?? DEFAULT_CHART_PALETTE;
  } catch {
    return DEFAULT_CHART_PALETTE;
  }
}

export function setStoredChartPalette(
  palette: ChartPalette,
  storage?: Pick<Storage, "setItem">,
): void {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    store?.setItem(CHART_PALETTE_STORAGE_KEY, palette);
  } catch {
    // Storage may be blocked or full; the choice still applies to this page.
  }
}

export interface ChartPaletteRoot {
  dataset: {
    chartPalette?: string;
  };
}

/** Put the choice on <html> so every SVG and canvas chart sees it. */
export function applyChartPalette(
  palette: ChartPalette,
  root: ChartPaletteRoot | undefined = typeof document === "undefined"
    ? undefined
    : document.documentElement,
): void {
  if (!root) return;
  root.dataset.chartPalette = palette;
}

/**
 * Inline blocking script for <head>, matching THEME_SCRIPT's pattern. It sets
 * the palette before charts first paint, so a stored color-blind choice does
 * not flash the default colours first.
 */
export const CHART_PALETTE_SCRIPT = `(function() {
  try {
    var stored = null;
    try {
      stored = localStorage.getItem("${CHART_PALETTE_STORAGE_KEY}");
    } catch (e) {}
    var palette = stored === "colorblind" ? "colorblind" : "default";
    document.documentElement.setAttribute("data-chart-palette", palette);
  } catch (e) {}
})();`;

