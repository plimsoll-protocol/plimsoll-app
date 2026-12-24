import { describe, expect, it } from "vitest";
import {
  chartPlaceholderDataUri,
  chartPlaceholderSvg,
  cssUrl,
  imageReducer,
  imageStatusText,
  initialImageState,
  safeImageSrc,
} from "../lib/progressive-image";

describe("chartPlaceholderSvg", () => {
  it("draws the requested number of bars in the requested size", () => {
    const svg = chartPlaceholderSvg({ width: 320, height: 160, bars: 5, seed: 3 });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="320"');
    expect(svg).toContain('height="160"');
    expect(svg.match(/<rect /g)).toHaveLength(5);
    expect(svg).toContain('viewBox="0 0 320 160"');
  });

  it("is deterministic for one seed and changes with another", () => {
    const options = { width: 200, height: 100, bars: 8, seed: 42 };
    expect(chartPlaceholderSvg(options)).toBe(chartPlaceholderSvg(options));
    expect(chartPlaceholderSvg({ ...options, seed: 43 })).not.toBe(chartPlaceholderSvg(options));
  });

  it("clamps sizes and bar counts into a drawable range", () => {
    expect(chartPlaceholderSvg({ width: 0, height: -5 })).toContain('viewBox="0 0 1 1"');
    expect(chartPlaceholderSvg({ bars: 1 }).match(/<rect /g)).toHaveLength(3);
    expect(chartPlaceholderSvg({ bars: 500 }).match(/<rect /g)).toHaveLength(40);
  });

  it("refuses colours that are not hex values", () => {
    const svg = chartPlaceholderSvg({ color: '"/><script>alert(1)</script>', grid: "red" });
    expect(svg).not.toContain("script");
    expect(svg).toContain('fill="#8cc4ef"');
    expect(svg).toContain('stroke="#8c877d"');
  });

  it("accepts an explicit hex colour", () => {
    expect(chartPlaceholderSvg({ color: "#123456" })).toContain('fill="#123456"');
  });
});

describe("chartPlaceholderDataUri", () => {
  it("encodes the SVG so it is safe in an img src or CSS url", () => {
    const uri = chartPlaceholderDataUri({ width: 64, height: 32, bars: 4 });
    expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
    expect(uri).not.toContain("<");
    expect(uri).not.toContain('"');
    expect(decodeURIComponent(uri.slice("data:image/svg+xml,".length))).toContain("<svg");
  });
});

describe("safeImageSrc", () => {
  it("allows same-origin paths and image data URIs", () => {
    for (const src of [
      "/charts/coverage.png",
      "charts/coverage.png",
      "./charts/coverage.png",
      "data:image/png;base64,AAAA",
      "data:image/svg+xml,%3Csvg%2F%3E",
      "data:image/webp;base64,AAAA",
    ]) {
      expect(safeImageSrc(src), src).toBe(src);
    }
  });

  it("refuses scripts, non-image data URIs and remote URLs", () => {
    for (const src of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml", // no comma or parameters: not a complete URI
      "//evil.example/chart.png",
      "https://evil.example/chart.png",
      "blob:https://plimsoll.example/1234",
      "  ",
    ]) {
      expect(safeImageSrc(src), src).toBeUndefined();
    }
    expect(safeImageSrc(null)).toBeUndefined();
    expect(safeImageSrc(undefined)).toBeUndefined();
  });
});

describe("imageReducer", () => {
  it("starts idle without a source and loading with one", () => {
    expect(initialImageState()).toEqual({ phase: "idle", attempt: 0, src: null, error: null });
    expect(initialImageState("/chart.png")).toEqual({
      phase: "loading",
      attempt: 0,
      src: "/chart.png",
      error: null,
    });
  });

  it("moves to loaded on load", () => {
    const loading = initialImageState("/chart.png");
    expect(imageReducer(loading, { type: "load" })).toMatchObject({
      phase: "loaded",
      error: null,
    });
  });

  it("moves to error and keeps a message", () => {
    const loading = initialImageState("/chart.png");
    expect(imageReducer(loading, { type: "error", message: "404" })).toMatchObject({
      phase: "error",
      error: "404",
    });
    expect(imageReducer(loading, { type: "error" })).toMatchObject({
      phase: "error",
      error: "The image could not be loaded.",
    });
  });

  it("retries from an error with a new attempt number", () => {
    const failed = imageReducer(initialImageState("/chart.png"), {
      type: "error",
      message: "timeout",
    });
    expect(imageReducer(failed, { type: "retry" })).toEqual({
      phase: "loading",
      attempt: 1,
      src: "/chart.png",
      error: null,
    });
  });

  it("ignores retry when there is no source", () => {
    const idle = initialImageState();
    expect(imageReducer(idle, { type: "retry" })).toBe(idle);
  });

  it("resets every field when the source changes", () => {
    const loaded = imageReducer(initialImageState("/old.png"), { type: "load" });
    expect(imageReducer(loaded, { type: "reset", src: "/new.png" })).toEqual({
      phase: "loading",
      attempt: 0,
      src: "/new.png",
      error: null,
    });
    expect(imageReducer(loaded, { type: "reset", src: null })).toEqual({
      phase: "idle",
      attempt: 0,
      src: null,
      error: null,
    });
  });
});

describe("imageStatusText", () => {
  it("describes loading and loaded states", () => {
    expect(imageStatusText("loading", "Coverage chart")).toBe("Loading Coverage chart…");
    expect(imageStatusText("loaded", "Coverage chart")).toBe("Coverage chart loaded.");
    expect(imageStatusText("idle", "Coverage chart")).toBe("");
    expect(imageStatusText("error", "Coverage chart")).toBe("");
  });
});

describe("cssUrl", () => {
  it("quotes the value and escapes characters that would end it early", () => {
    expect(cssUrl('data:image/svg+xml,<svg fill="#fff"/>')).toBe(
      'url("data:image/svg+xml,<svg%20fill=%22%23fff%22/>")',
    );
    expect(cssUrl("/charts/a.png")).toBe('url("/charts/a.png")');
  });
});
