import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverageSparkline, sparklinePath } from "../components/CoverageSparkline";

const points = [
  { t: 300, bps: 10_500 },
  { t: 100, bps: 9_500 },
  { t: 200, bps: 10_000 },
];

describe("CoverageSparkline", () => {
  it("builds a time-ordered path from coverage points", () => {
    const d = sparklinePath(points, 100, 24);
    expect(d.startsWith("M")).toBe(true);
    expect(d.split(" ")).toHaveLength(3);
    expect(d).toContain("L");
  });

  it("returns an empty path for no points", () => {
    expect(sparklinePath([])).toBe("");
  });

  it("renders an accessible sparkline svg with a trend summary", () => {
    const html = renderToStaticMarkup(
      createElement(CoverageSparkline, { points, label: "PUSD coverage trend" }),
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="PUSD coverage trend: 95.00% to 105.00%"');
    expect(html).toContain("<path");
    expect(html).toContain('stroke="var(--sea)"');
  });

  it("accepts evenly spaced values and renders a single point as a dot", () => {
    const one = renderToStaticMarkup(createElement(CoverageSparkline, { values: [10_000] }));
    expect(one).toContain("<circle");
    const many = renderToStaticMarkup(
      createElement(CoverageSparkline, { values: [9_000, 10_000], label: "Trend" }),
    );
    expect(many).toContain("<path");
  });

  it("renders nothing without data", () => {
    expect(renderToStaticMarkup(createElement(CoverageSparkline, { points: [] }))).toBe("");
  });
});
