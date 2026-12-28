import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "../app/settings/page";
import {
  CHART_PALETTE_OPTIONS,
  CHART_PALETTE_SCRIPT,
  CHART_PALETTE_STORAGE_KEY,
  DEFAULT_CHART_PALETTE,
  applyChartPalette,
  getStoredChartPalette,
  parseChartPalette,
  setStoredChartPalette,
} from "../lib/chart-palette";

afterEach(() => vi.unstubAllGlobals());

function makeStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    dump: () => Object.fromEntries(store),
  };
}

describe("chart palette preference", () => {
  it("offers the default and the color-blind friendly palettes", () => {
    expect(CHART_PALETTE_OPTIONS.map((option) => option.value)).toEqual(["default", "colorblind"]);
    expect(DEFAULT_CHART_PALETTE).toBe("default");
  });

  it("accepts only known palette names", () => {
    expect(parseChartPalette("colorblind")).toBe("colorblind");
    expect(parseChartPalette("default")).toBe("default");
    expect(parseChartPalette("system")).toBeNull();
    expect(parseChartPalette(null)).toBeNull();
  });

  it("reads and writes the stored choice, falling back to the default", () => {
    const storage = makeStorage();
    expect(getStoredChartPalette(storage)).toBe("default");
    setStoredChartPalette("colorblind", storage);
    expect(storage.dump()[CHART_PALETTE_STORAGE_KEY]).toBe("colorblind");
    expect(getStoredChartPalette(storage)).toBe("colorblind");

    const invalid = makeStorage({ [CHART_PALETTE_STORAGE_KEY]: "neon" });
    expect(getStoredChartPalette(invalid)).toBe("default");
  });

  it("does not throw when storage is blocked", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(getStoredChartPalette(broken)).toBe("default");
    expect(() => setStoredChartPalette("colorblind", broken)).not.toThrow();
  });

  it("applies the palette as a data attribute on the root", () => {
    const root = { dataset: {} as { chartPalette?: string } };
    applyChartPalette("colorblind", root);
    expect(root.dataset.chartPalette).toBe("colorblind");
  });

  it("appears as a radio choice in Settings", () => {
    const html = renderToStaticMarkup(createElement(SettingsPage));
    expect(html).toContain("Chart colour palette");
    expect(html).toContain('name="chart-palette"');
    expect(html).toContain('value="default"');
    expect(html).toContain('value="colorblind"');
    expect(html).toContain("Color-blind friendly");
  });

  it("applies the stored palette before the first chart paint", () => {
    const root = {
      dataset: {} as { chartPalette?: string },
      setAttribute(name: string, value: string) {
        if (name === "data-chart-palette") this.dataset.chartPalette = value;
      },
    };
    vi.stubGlobal("document", { documentElement: root });
    vi.stubGlobal("localStorage", makeStorage({ [CHART_PALETTE_STORAGE_KEY]: "colorblind" }));

    new Function(CHART_PALETTE_SCRIPT)();
    expect(root.dataset.chartPalette).toBe("colorblind");

    vi.stubGlobal("localStorage", makeStorage());
    new Function(CHART_PALETTE_SCRIPT)();
    expect(root.dataset.chartPalette).toBe("default");
  });
});

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

function declarations(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // The selector may be alone or the first entry in a selector list.
  const match = new RegExp(`${escaped}[^{]*\\{([^}]*)\\}`, "m").exec(css);
  expect(match, `missing ${selector} block`).not.toBeNull();
  const vars: Record<string, string> = {};
  for (const line of (match?.[1] ?? "").split("\n")) {
    const declaration = /^\s*(--[\w-]+):\s*(#[0-9a-fA-F]{6});/.exec(line);
    if (declaration?.[1] && declaration[2]) vars[declaration[1]] = declaration[2];
  }
  return vars;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const COLORBLIND_CASES = [
  {
    name: "light",
    selector: ':root[data-chart-palette="colorblind"]',
    surface: "#ffffff",
  },
  {
    name: "dark",
    selector: ':root[data-chart-palette="colorblind"][data-theme="dark"]',
    surface: "#142230",
  },
] as const;

describe.each(COLORBLIND_CASES)("color-blind palette ($name)", ({ selector, surface }) => {
  const vars = declarations(selector);

  it("recolours lines, points, the reference line and every series", () => {
    for (const name of ["--chart-line", "--chart-point", "--chart-ref"] as const) {
      expect(vars[name], name).toBeDefined();
    }
    for (const n of [1, 2, 3, 4, 5]) {
      expect(vars[`--series-${n}`], `--series-${n}`).toBeDefined();
    }
  });

  it("keeps every chart colour at WCAG AA non-text contrast", () => {
    for (const name of [
      "--chart-line",
      "--chart-point",
      "--chart-ref",
      "--series-1",
      "--series-2",
      "--series-3",
      "--series-4",
      "--series-5",
    ] as const) {
      expect(contrast(vars[name] ?? "", surface), name).toBeGreaterThanOrEqual(3);
    }
  });
});
