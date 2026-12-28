import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartTooltip } from "../components/ChartTooltip";
import { ChartBar, ChartPie } from "../components/charts";
import { HistoryChart } from "../components/HistoryChart";
import {
  barIndexAt,
  clampTooltipX,
  formatBpsExact,
  formatCount,
  formatPercent,
  formatUtcFull,
  nearestPointIndex,
  nextKeyboardIndex,
  pieSliceIndexAt,
} from "../lib/chart-tooltip";

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

describe("chart tooltip helpers", () => {
  it("formats exact chart values", () => {
    expect(formatBpsExact(10_200)).toBe("102.00% (10,200 bps)");
    expect(formatBpsExact(9_950)).toBe("99.50% (9,950 bps)");
    expect(formatCount(1_200)).toBe("1,200");
    expect(formatCount(1.5)).toBe("1.5");
    expect(formatPercent(1, 4)).toBe("25.00%");
    expect(formatPercent(1, 0)).toBe("0.00%");
    expect(formatUtcFull(0)).toBe("1970-01-01 00:00:00 UTC");
  });

  it("finds the nearest point by x position", () => {
    expect(nearestPointIndex([10, 20, 30], 4)).toBe(0);
    expect(nearestPointIndex([10, 20, 30], 24)).toBe(1);
    expect(nearestPointIndex([10, 20, 30], 99)).toBe(2);
    expect(nearestPointIndex([], 10)).toBe(-1);
  });

  it("maps bar and pie positions to the hovered item", () => {
    expect(barIndexAt(50, 50, 300, 3)).toBe(0);
    expect(barIndexAt(149, 50, 300, 3)).toBe(0);
    expect(barIndexAt(151, 50, 300, 3)).toBe(1);
    expect(barIndexAt(349, 50, 300, 3)).toBe(2);
    expect(barIndexAt(49, 50, 300, 3)).toBe(-1);
    expect(barIndexAt(351, 50, 300, 3)).toBe(-1);

    expect(pieSliceIndexAt(100, 70, 100, 100, 50, [1, 1])).toBe(0);
    expect(pieSliceIndexAt(130, 100, 100, 100, 50, [1, 1])).toBe(0);
    expect(pieSliceIndexAt(100, 130, 100, 100, 50, [1, 1])).toBe(1);
    expect(pieSliceIndexAt(200, 200, 100, 100, 50, [1, 1])).toBe(-1);
    expect(pieSliceIndexAt(100, 70, 100, 100, 50, [0, 0])).toBe(-1);
  });

  it("navigates items with the keyboard and clamps tooltip position", () => {
    expect(nextKeyboardIndex("ArrowRight", -1, 3)).toBe(0);
    expect(nextKeyboardIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextKeyboardIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextKeyboardIndex("Home", 2, 3)).toBe(0);
    expect(nextKeyboardIndex("End", 0, 3)).toBe(2);
    expect(nextKeyboardIndex("Escape", 1, 3)).toBe(-1);
    expect(nextKeyboardIndex("Tab", 1, 3)).toBeNull();

    expect(clampTooltipX(10, 400, 100)).toBe(100);
    expect(clampTooltipX(390, 400, 100)).toBe(300);
    expect(clampTooltipX(10, 150, 100)).toBe(75);
  });
});

describe("chart tooltips", () => {
  it("renders a positioned tooltip", () => {
    const html = renderToStaticMarkup(
      // ChartTooltip requires children, and createElement in a .ts test can
      // only satisfy that through the props object.
      // eslint-disable-next-line react/no-children-prop
      createElement(ChartTooltip, { id: "tip", x: 40, y: 50, children: "exact value" }),
    );
    expect(html).toContain('role="tooltip"');
    expect(html).toContain('class="chart-tooltip"');
    expect(html).toContain("left:40px");
    expect(html).toContain("top:50px");
    expect(html).toContain("exact value");
  });

  it("gives canvas charts a focusable keyboard path", () => {
    const bar = renderToStaticMarkup(
      createElement(ChartBar, {
        data: [
          { label: "2026-12-18", value: 2 },
          { label: "2026-12-19", value: 5 },
        ],
      }),
    );
    expect(bar).toContain('class="chart-canvas"');
    expect(bar).toContain('tabindex="0"');
    expect(bar).toContain("left and right arrow keys");
    expect(bar).toContain('role="status"');
    expect(bar).not.toContain('role="tooltip"');

    const pie = renderToStaticMarkup(
      createElement(ChartPie, {
        data: [
          { label: "Auditor", value: 2, color: "var(--ok)" },
          { label: "Issuer", value: 3, color: "var(--sea)" },
        ],
      }),
    );
    expect(pie).toContain('class="chart-canvas"');
    expect(pie).toContain('tabindex="0"');
    expect(pie).toContain("left and right arrow keys");
    expect(pie).toContain('role="status"');
  });

  it("renders the history chart with a keyboard path and live tooltip region", () => {
    const html = renderToStaticMarkup(
      createElement(HistoryChart, {
        points: [
          { t: 1_700_000_000, bps: 10_200 },
          { t: 1_700_086_400, bps: 9_900 },
        ],
      }),
    );
    expect(html).toContain('class="history-chart"');
    expect(html).toContain('role="img"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain("left and right arrow keys");
    expect(html).toContain('role="status"');
    expect(html).toContain("<circle");
  });

  it("styles tooltips with theme tokens so dark mode works", () => {
    expect(css).toContain(".chart-tooltip {");
    expect(css).toMatch(/\.chart-tooltip \{[\s\S]*background: var\(--ink\);/);
    expect(css).toMatch(/\.chart-tooltip \{[\s\S]*color: var\(--paper\);/);
    expect(css).toContain(".chart-tooltip-below");
    expect(css).toContain(".chart-plot svg:focus-visible");
  });
});
