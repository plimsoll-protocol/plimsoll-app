import { coverageStatus, type CoverageStatus } from "@plimsoll/sdk";

const DAY_SECONDS = 86_400;

/** Number of calendar weeks shown in the asset coverage heatmap. */
export const HEATMAP_WEEKS = 52;

/** Number of calendar cells in the heatmap (seven days per week). */
export const HEATMAP_DAYS = HEATMAP_WEEKS * 7;

export interface HeatmapReport {
  /** Report as-of time in unix seconds (UTC). */
  asOf: number;
  /** Reported reserves in smallest units. */
  amount: bigint;
}

export interface HeatmapDay {
  /** UTC calendar date, YYYY-MM-DD. */
  date: string;
  /** Start of the UTC day in unix seconds. */
  start: number;
  /** Coverage ratio in basis points, or null when supply or report is missing. */
  bps: number | null;
  /** Coverage level for this day, using the SDK coverage rule. */
  status: CoverageStatus;
  /** As-of time of the report used for this day, or null. */
  reportAsOf: number | null;
  /** True for trailing cells in the current week after today. */
  future: boolean;
}

/** Seven calendar cells for one week, indexed Sunday (0) through Saturday (6). */
export type HeatmapWeek = (HeatmapDay | null)[];

export interface HeatmapSummary {
  covered: number;
  under: number;
  stale: number;
  unknown: number;
  /** Non-future days counted in the summary. */
  total: number;
}

/** Start of the UTC day that contains `epochSeconds`. */
export function utcDayStart(epochSeconds: number): number {
  return Math.floor(epochSeconds / DAY_SECONDS) * DAY_SECONDS;
}

/** Formats unix seconds as a UTC calendar date, YYYY-MM-DD. */
export function isoDate(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().slice(0, 10);
}

/**
 * Builds a calendar grid of daily coverage levels ending in the current week.
 *
 * The grid starts on a Sunday and has `weeks * 7` cells. Each past or present
 * day uses the newest report whose `asOf` falls on or before the end of that
 * UTC day. The ratio is computed against the supplied circulating supply. Days
 * after today are marked `future` and left uncoloured.
 */
export function buildHeatmap(
  reports: readonly HeatmapReport[],
  supply: bigint | null | undefined,
  nowSeconds: number,
  weeks: number = HEATMAP_WEEKS,
): HeatmapDay[] {
  const safeWeeks = Math.max(1, Math.trunc(weeks));
  const today = utcDayStart(nowSeconds);
  const todayDow = new Date(today * 1000).getUTCDay();
  const start = today - (todayDow + (safeWeeks - 1) * 7) * DAY_SECONDS;
  const totalDays = safeWeeks * 7;
  const sorted = [...reports].sort((a, b) => a.asOf - b.asOf);
  const hasSupply = supply != null && supply > 0n;

  const days: HeatmapDay[] = [];
  let cursor = -1;

  for (let i = 0; i < totalDays; i++) {
    const dayStart = start + i * DAY_SECONDS;
    const date = isoDate(dayStart);
    const future = dayStart > today;

    if (future) {
      days.push({
        date,
        start: dayStart,
        bps: null,
        status: "unknown",
        reportAsOf: null,
        future: true,
      });
      continue;
    }

    const dayEnd = dayStart + DAY_SECONDS - 1;
    while (cursor + 1 < sorted.length && (sorted[cursor + 1]?.asOf ?? Infinity) <= dayEnd) {
      cursor += 1;
    }
    const report = cursor >= 0 ? sorted[cursor] : undefined;

    let bps: number | null = null;
    if (report && hasSupply && supply) {
      bps = Number((report.amount * 10_000n) / supply);
    }

    const status =
      hasSupply && report && bps !== null
        ? coverageStatus(bps, { report: Math.max(0, dayEnd - report.asOf), supply: null })
        : "unknown";

    days.push({
      date,
      start: dayStart,
      bps,
      status,
      reportAsOf: report ? report.asOf : null,
      future: false,
    });
  }

  return days;
}

/** Splits a Sunday-first flat day list into week columns for rendering. */
export function heatmapWeeks(days: readonly HeatmapDay[]): HeatmapWeek[] {
  const weeks: HeatmapWeek[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const week: HeatmapWeek = [null, null, null, null, null, null, null];
    for (let dow = 0; dow < 7; dow++) {
      const day = days[i + dow];
      if (day) week[dow] = day;
    }
    weeks.push(week);
  }
  return weeks;
}

/** Counts coverage levels for the non-future days in a heatmap. */
export function summariseHeatmap(days: readonly HeatmapDay[]): HeatmapSummary {
  const counts: HeatmapSummary = {
    covered: 0,
    under: 0,
    stale: 0,
    unknown: 0,
    total: 0,
  };
  for (const day of days) {
    if (day.future) continue;
    counts[day.status] += 1;
    counts.total += 1;
  }
  return counts;
}
