import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverageHeatmap, heatmapDayLabel } from "../components/CoverageHeatmap";
import { isSummaryActive } from "../components/HeaderSummary";
import { buildHeatmap, isoDate, utcDayStart } from "../lib/heatmap";

const NOW = Date.UTC(2026, 11, 23, 12) / 1000;
const SUPPLY = 1_000_000n;

describe("isSummaryActive", () => {
  it("shows the header summary only after the sentinel leaves through the top", () => {
    expect(isSummaryActive(-1, false)).toBe(true);
    expect(isSummaryActive(40, false)).toBe(false);
    expect(isSummaryActive(-1, true)).toBe(false);
    expect(isSummaryActive(40, true)).toBe(false);
  });
});

describe("CoverageHeatmap", () => {
  it("renders one labelled cell per calendar day, including future cells", () => {
    const days = buildHeatmap([{ asOf: utcDayStart(NOW) + 60, amount: SUPPLY }], SUPPLY, NOW);
    const html = renderToStaticMarkup(createElement(CoverageHeatmap, { days }));

    expect(html).toContain('data-testid="coverage-heatmap"');
    expect(html).toContain('class="heatmap-scroll"');
    expect((html.match(/data-date="/g) ?? []).length).toBe(days.length);
    expect(html).toContain(`data-date="${isoDate(utcDayStart(NOW))}"`);
    expect(html).toContain("Fully backed (100.00%)");
    expect(html).toContain("Daily coverage levels from");
  });

  it("labels future days and days without data clearly", () => {
    const days = buildHeatmap([], SUPPLY, NOW);
    const empty = days.find((day) => !day.future)!;
    const future = days.find((day) => day.future);
    expect(heatmapDayLabel(empty)).toContain("No data");
    if (future) expect(heatmapDayLabel(future)).toContain("upcoming");
  });
});
