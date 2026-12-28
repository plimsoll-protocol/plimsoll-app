import { describe, expect, it } from "vitest";
import {
  HEATMAP_DAYS,
  HEATMAP_WEEKS,
  buildHeatmap,
  heatmapWeeks,
  isoDate,
  summariseHeatmap,
  utcDayStart,
} from "../lib/heatmap";

const DAY = 86_400;
// Wednesday 23 December 2026, midday UTC.
const NOW = Date.UTC(2026, 11, 23, 12) / 1000;
const SUPPLY = 1_000_000n;

describe("buildHeatmap", () => {
  it("builds 52 Sunday-first weeks ending in the current week", () => {
    const days = buildHeatmap([], SUPPLY, NOW);
    expect(HEATMAP_DAYS).toBe(364);
    expect(days).toHaveLength(HEATMAP_DAYS);
    expect(new Date(days[0]!.start * 1000).getUTCDay()).toBe(0);
    expect(heatmapWeeks(days)).toHaveLength(HEATMAP_WEEKS);
    expect(heatmapWeeks(days).every((week) => week.length === 7)).toBe(true);
  });

  it("marks cells after today as future", () => {
    const days = buildHeatmap([], SUPPLY, NOW);
    const today = isoDate(utcDayStart(NOW));
    const future = days.filter((day) => day.future);
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((day) => day.date > today && day.status === "unknown")).toBe(true);
    expect(days.find((day) => day.date === today)?.future).toBe(false);
  });

  it("uses the newest report on or before each day and keeps old days stale", () => {
    const today = utcDayStart(NOW);
    const recent = today + 60;
    const old = today - 10 * DAY + 60;
    const days = buildHeatmap(
      [
        { asOf: recent, amount: SUPPLY },
        { asOf: old, amount: SUPPLY / 2n },
      ],
      SUPPLY,
      NOW,
    );

    const todayCell = days.find((day) => day.date === isoDate(today));
    expect(todayCell?.status).toBe("covered");
    expect(todayCell?.bps).toBe(10_000);
    expect(todayCell?.reportAsOf).toBe(recent);

    const reportDay = days.find((day) => day.date === isoDate(utcDayStart(old)));
    expect(reportDay?.bps).toBe(5_000);
    expect(reportDay?.status).toBe("under");

    const staleDay = days.find((day) => day.date === isoDate(utcDayStart(old + 9 * DAY)));
    expect(staleDay?.status).toBe("stale");
    expect(staleDay?.reportAsOf).toBe(old);
  });

  it("marks days before the first report and days without supply as having no data", () => {
    const days = buildHeatmap([{ asOf: utcDayStart(NOW), amount: SUPPLY }], 0n, NOW);
    expect(days.every((day) => day.bps === null && day.status === "unknown")).toBe(true);

    const before = buildHeatmap([{ asOf: utcDayStart(NOW), amount: SUPPLY }], SUPPLY, NOW).find(
      (day) => day.start < utcDayStart(NOW),
    );
    expect(before?.status).toBe("unknown");
    expect(before?.reportAsOf).toBeNull();
  });
});

describe("summariseHeatmap", () => {
  it("counts only non-future days", () => {
    const today = utcDayStart(NOW);
    const days = buildHeatmap([{ asOf: today + 60, amount: SUPPLY }], SUPPLY, NOW);
    const summary = summariseHeatmap(days);
    expect(summary.total).toBe(days.filter((day) => !day.future).length);
    expect(summary.covered).toBeGreaterThan(0);
    expect(summary.covered + summary.under + summary.stale + summary.unknown).toBe(summary.total);
  });
});
