import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ChartBar, ChartPie } from "../components/charts";
import {
  ChartImage,
  ChartImageFrame,
  ChartPlaceholder,
  type ChartImageSource,
} from "../components/charts/ChartImage";
import { HistoryChart } from "../components/HistoryChart";

const noop = () => undefined;

function frame(overrides: Partial<Parameters<typeof ChartImageFrame>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(ChartImageFrame, {
      src: "/charts/coverage.png",
      alt: "Coverage history",
      width: 640,
      height: 280,
      placeholder: "data:image/png;base64,AAAA",
      blurPx: 16,
      phase: "loading",
      attempt: 0,
      priority: false,
      errorMessage: "The chart image could not be loaded.",
      onLoad: noop,
      onError: noop,
      onRetry: noop,
      ...overrides,
    }),
  );
}

describe("ChartImageFrame", () => {
  it("renders a blurred placeholder and a lazy image while loading", () => {
    const html = frame();
    expect(html).toContain('class="chart-image"');
    expect(html).toContain('data-phase="loading"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("chart-image__placeholder");
    expect(html).toContain("background-image:url(&quot;data:image/png;base64,AAAA&quot;)");
    expect(html).toContain("filter:blur(16px)");
    expect(html).toContain('src="/charts/coverage.png"');
    expect(html).toContain('alt="Coverage history"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toContain('data-loaded="false"');
    expect(html).toContain("chart-image__loading");
    expect(html).toContain("Loading Coverage history…");
    expect(html).not.toContain("chart-image__error");
  });

  it("loads eagerly when the image is above the fold", () => {
    const html = frame({ priority: true });
    expect(html).toContain('loading="eager"');
    expect(html).toContain('fetchPriority="high"');
  });

  it("marks the image as loaded and hides the loading status", () => {
    const html = frame({ phase: "loaded" });
    expect(html).toContain('data-phase="loaded"');
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('data-loaded="true"');
    expect(html).toContain("Coverage history loaded.");
    expect(html).not.toContain("chart-image__loading");
  });

  it("shows an alert and a retry button on error", () => {
    const html = frame({
      phase: "error",
      attempt: 2,
      errorMessage: "Could not load the chart.",
    });
    expect(html).toContain('data-phase="error"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Could not load the chart.");
    expect(html).toContain("chart-image__retry");
    expect(html).toContain("Retry</button>");
    expect(html).toContain('data-loaded="false"');
  });

  it("renders an empty state without a source", () => {
    const html = frame({ src: undefined });
    expect(html).toContain("chart-image--empty");
    expect(html).toContain("No chart image available.");
    expect(html).toContain('aria-label="Coverage history (no image available)"');
    expect(html).not.toContain("<img");
  });

  it("renders a caller-provided empty fallback", () => {
    const html = frame({
      src: undefined,
      fallback: createElement("p", null, "No snapshot yet."),
    });
    expect(html).toContain("No snapshot yet.");
    expect(html).not.toContain("No chart image available.");
  });
});

describe("ChartImage", () => {
  it("starts in the loading state with a generated placeholder", () => {
    const html = renderToStaticMarkup(
      createElement(ChartImage, { src: "/charts/coverage.png", alt: "Coverage history" }),
    );
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('src="/charts/coverage.png"');
    expect(html).toContain("data:image/svg+xml"); // placeholder is an SVG data URI
    expect(html).toContain("Loading Coverage history…");
  });

  it("uses a supplied blur placeholder", () => {
    const html = renderToStaticMarkup(
      createElement(ChartImage, {
        src: "/charts/coverage.png",
        alt: "Coverage history",
        blurDataUrl: "/charts/coverage-blur.png",
      }),
    );
    expect(html).toContain("background-image:url(&quot;/charts/coverage-blur.png&quot;)");
  });

  it("falls back to the empty state for an unsafe source", () => {
    const html = renderToStaticMarkup(
      createElement(ChartImage, { src: "javascript:alert(1)", alt: "Coverage history" }),
    );
    expect(html).toContain("chart-image--empty");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<img");
  });

  it("passes a custom error message through to the frame", () => {
    const html = frame({ phase: "error", errorMessage: "Chart failed to load." });
    expect(html).toContain("Chart failed to load.");
  });
});

describe("ChartPlaceholder", () => {
  it("renders a labelled blurred silhouette", () => {
    const html = renderToStaticMarkup(
      createElement(ChartPlaceholder, { height: 160, label: "Coverage history chart" }),
    );
    expect(html).toContain('class="chart-placeholder"');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Coverage history chart loading"');
    expect(html).toContain("chart-placeholder__blur");
    expect(html).toContain("data:image/svg+xml");
  });
});

describe("chart components with an image", () => {
  const image: ChartImageSource = {
    src: "/charts/reports.png",
    alt: "Reports per day",
    width: 640,
    height: 280,
  };

  it("ChartBar renders a progressive image instead of a canvas", () => {
    const html = renderToStaticMarkup(
      createElement(ChartBar, { data: [{ label: "Mon", value: 2 }], image }),
    );
    expect(html).toContain('src="/charts/reports.png"');
    expect(html).toContain('alt="Reports per day"');
    expect(html).toContain("chart-image__placeholder");
    expect(html).not.toContain("<canvas");
  });

  it("ChartBar keeps the canvas when no image is supplied", () => {
    const html = renderToStaticMarkup(
      createElement(ChartBar, { data: [{ label: "Mon", value: 2 }] }),
    );
    expect(html).toContain("<canvas");
    expect(html).not.toContain("chart-image");
  });

  it("ChartPie renders a progressive image instead of a canvas", () => {
    const html = renderToStaticMarkup(
      createElement(ChartPie, {
        data: [{ label: "Auditor", value: 1, color: "#17734a" }],
        image: { ...image, alt: "Tier distribution" },
      }),
    );
    expect(html).toContain('src="/charts/reports.png"');
    expect(html).toContain('alt="Tier distribution"');
    expect(html).not.toContain("<canvas");
  });

  it("HistoryChart renders an image even before any points exist", () => {
    const html = renderToStaticMarkup(
      createElement(HistoryChart, {
        points: [],
        image: { src: "/charts/history.png", alt: "Coverage history chart (UTC)" },
      }),
    );
    expect(html).toContain("history-chart");
    expect(html).toContain('src="/charts/history.png"');
    expect(html).toContain("chart-image__placeholder");
  });

  it("HistoryChart still renders the SVG without an image", () => {
    const html = renderToStaticMarkup(
      createElement(HistoryChart, {
        points: [
          { t: 1_700_000_000, bps: 9_500 },
          { t: 1_700_086_400, bps: 10_100 },
        ],
      }),
    );
    expect(html).toContain("<svg");
    expect(html).toContain("Coverage history chart (UTC)");
    expect(html).not.toContain("chart-image");
  });
});

describe("image event handlers", () => {
  it("does not call a handler during static rendering", () => {
    const onLoad = vi.fn();
    renderToStaticMarkup(
      createElement(ChartImage, { src: "/charts/coverage.png", alt: "Coverage", onLoad }),
    );
    expect(onLoad).not.toHaveBeenCalled();
  });
});
