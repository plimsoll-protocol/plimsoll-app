import { bpsToPercent, type CoverageStatus } from "@plimsoll/sdk";
import { heatmapWeeks, summariseHeatmap, type HeatmapDay, type HeatmapWeek } from "@/lib/heatmap";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const STATUS_LABEL: Record<CoverageStatus, string> = {
  covered: "Fully backed",
  under: "Under-backed",
  stale: "Report stale",
  unknown: "No data",
};

const LEGEND_STATUSES: readonly CoverageStatus[] = ["covered", "under", "stale", "unknown"];

/** Plain-language label for one cell, used as its accessible name and tooltip. */
export function heatmapDayLabel(day: HeatmapDay): string {
  if (day.future) return `${day.date}: upcoming`;
  const status = STATUS_LABEL[day.status];
  const ratio = day.bps !== null ? bpsToPercent(day.bps) : null;
  return ratio ? `${day.date}: ${status} (${ratio})` : `${day.date}: ${status}`;
}

function firstDated(week: HeatmapWeek | undefined): HeatmapDay | undefined {
  return week?.find((day): day is HeatmapDay => day !== null && !day.future);
}

function monthLabel(weeks: readonly HeatmapWeek[], index: number): string {
  const current = firstDated(weeks[index]);
  if (!current) return "";
  const previous = index > 0 ? firstDated(weeks[index - 1]) : undefined;
  if (previous && previous.date.slice(0, 7) === current.date.slice(0, 7)) return "";
  return new Date(current.start * 1000).toLocaleString("en-GB", {
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * Calendar view of daily coverage levels. Weeks run left to right, weekdays
 * top to bottom. Every cell names its date and coverage level in its tooltip
 * and accessible name. Colour is never the only signal: the caption summarizes
 * the counts by level, and each cell carries the same text.
 */
export function CoverageHeatmap({ days }: { days: readonly HeatmapDay[] }) {
  const weeks = heatmapWeeks(days);
  const summary = summariseHeatmap(days);
  const firstDay = days[0]?.date;
  const lastDay = days[days.length - 1]?.date;

  return (
    <figure className="coverage-heatmap" data-testid="coverage-heatmap">
      <div
        className="heatmap-scroll"
        role="region"
        aria-label="Coverage calendar, scroll horizontally to see earlier weeks"
        tabIndex={0}
      >
        <table className="heatmap-grid">
          <caption className="sr-only">
            Daily coverage levels from {firstDay} to {lastDay} (UTC).
          </caption>
          <thead>
            <tr>
              <th scope="col" className="heatmap-corner">
                <span className="sr-only">Weekday</span>
              </th>
              {weeks.map((_week, index) => (
                <th key={index} scope="col" className="heatmap-week-label">
                  {monthLabel(weeks, index)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((name, dow) => (
              <tr key={name}>
                <th scope="row" className="heatmap-day-label">
                  {name}
                </th>
                {weeks.map((week, index) => {
                  const day = week[dow] ?? null;
                  if (!day) return <td key={index} className="heatmap-empty" />;
                  const level = day.future ? "future" : day.status;
                  const label = heatmapDayLabel(day);
                  return (
                    <td key={index}>
                      <span
                        className={`heatmap-cell heatmap-${level}`}
                        data-date={day.date}
                        data-status={level}
                        title={label}
                        aria-label={label}
                        role="img"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="heatmap-caption">
        <span className="sub">
          {summary.total} days: {summary.covered} fully backed, {summary.under} under-backed,{" "}
          {summary.stale} stale, {summary.unknown} with no data.
        </span>
        <ul className="legend heatmap-legend">
          {LEGEND_STATUSES.map((status) => (
            <li key={status}>
              <span className={`heatmap-cell heatmap-${status}`} aria-hidden="true" />
              {STATUS_LABEL[status]}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
