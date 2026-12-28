import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PullToRefresh } from "../components/PullToRefresh";
import {
  PULL_MAX_DISTANCE_PX,
  PULL_TRIGGER_DISTANCE_PX,
  canStartPull,
  pullDistance,
  pullLabel,
  pullPhase,
  pullProgress,
  shouldRefreshOnRelease,
} from "../lib/pull-to-refresh";

describe("canStartPull", () => {
  it("starts only with one finger when the page is at the top", () => {
    expect(canStartPull(0, 1)).toBe(true);
    expect(canStartPull(-5, 1)).toBe(true);
    expect(canStartPull(1, 1)).toBe(false);
    expect(canStartPull(0, 2)).toBe(false);
    expect(canStartPull(0, 0)).toBe(false);
  });
});

describe("pullDistance", () => {
  it("is zero for upward or missing movement", () => {
    expect(pullDistance(-40)).toBe(0);
    expect(pullDistance(0)).toBe(0);
    expect(pullDistance(Number.NaN)).toBe(0);
  });

  it("damps downward movement and caps it", () => {
    expect(pullDistance(100)).toBeCloseTo(55);
    expect(pullDistance(10_000)).toBe(PULL_MAX_DISTANCE_PX);
  });
});

describe("pull progress and phases", () => {
  it("reports progress from 0 to 1", () => {
    expect(pullProgress(0)).toBe(0);
    expect(pullProgress(PULL_TRIGGER_DISTANCE_PX / 2)).toBeCloseTo(0.5);
    expect(pullProgress(PULL_TRIGGER_DISTANCE_PX * 2)).toBe(1);
  });

  it("moves through idle, pulling, armed and refreshing", () => {
    expect(pullPhase(0, false)).toBe("idle");
    expect(pullPhase(10, false)).toBe("pulling");
    expect(pullPhase(PULL_TRIGGER_DISTANCE_PX, false)).toBe("armed");
    expect(pullPhase(PULL_TRIGGER_DISTANCE_PX, true)).toBe("refreshing");
    expect(pullPhase(0, true)).toBe("refreshing");
  });

  it("refreshes only when released at or past the trigger distance", () => {
    expect(shouldRefreshOnRelease(PULL_TRIGGER_DISTANCE_PX - 1)).toBe(false);
    expect(shouldRefreshOnRelease(PULL_TRIGGER_DISTANCE_PX)).toBe(true);
    expect(shouldRefreshOnRelease(PULL_MAX_DISTANCE_PX)).toBe(true);
  });

  it("has an accessible label for each visible phase", () => {
    expect(pullLabel("idle")).toBe("");
    expect(pullLabel("pulling")).toMatch(/Pull/);
    expect(pullLabel("armed")).toMatch(/Release/);
    expect(pullLabel("refreshing")).toMatch(/Refreshing/);
  });
});

describe("PullToRefresh component", () => {
  it("renders a polite status region in the idle state", () => {
    const html = renderToStaticMarkup(createElement(PullToRefresh, { onRefresh: () => undefined }));
    expect(html).toContain('data-testid="pull-to-refresh"');
    expect(html).toContain('data-phase="idle"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("pull-to-refresh-spinner");
  });
});
