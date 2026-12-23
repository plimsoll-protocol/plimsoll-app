export interface SparklinePoint {
  /** Unix seconds. */
  t: number;
  /** Coverage in basis points. */
  bps: number;
}

const DEFAULT_WIDTH = 84;
const DEFAULT_HEIGHT = 24;
const PAD = 2;

function finitePoints(points: readonly SparklinePoint[]): SparklinePoint[] {
  return points.filter(
    (p) => Number.isFinite(p.t) && Number.isFinite(p.bps) && p.bps >= 0,
  );
}

/**
 * SVG path for a coverage sparkline. Exported so compact views and tests can
 * reuse the exact geometry without rendering.
 */
export function sparklinePath(
  points: readonly SparklinePoint[],
  width: number = DEFAULT_WIDTH,
  height: number = DEFAULT_HEIGHT,
): string {
  const pts = finitePoints(points);
  if (pts.length === 0) return "";
  const sorted = [...pts].sort((a, b) => a.t - b.t);
  const minT = sorted[0]!.t;
  const maxT = sorted[sorted.length - 1]!.t;
  const bpsValues = sorted.map((p) => p.bps);
  const yMax = Math.max(...bpsValues, 10_000);
  const yMin = Math.min(...bpsValues, 10_000);
  const innerW = Math.max(1, width - PAD * 2);
  const innerH = Math.max(1, height - PAD * 2);
  const span = yMax - yMin;

  const xOf = (index: number, t: number) => {
    if (sorted.length === 1) return PAD + innerW / 2;
    if (maxT === minT) return PAD + (index / (sorted.length - 1)) * innerW;
    return PAD + ((t - minT) / (maxT - minT)) * innerW;
  };
  const yOf = (bps: number) =>
    span === 0 ? PAD + innerH / 2 : PAD + (1 - (bps - yMin) / span) * innerH;

  return sorted
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i, p.t).toFixed(1)},${yOf(p.bps).toFixed(1)}`)
    .join(" ");
}

export function CoverageSparkline({
  points,
  values,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  label = "Coverage trend",
  className,
}: {
  /** Time-ordered coverage points. */
  points?: readonly SparklinePoint[];
  /** Convenience form for evenly spaced basis-point values. */
  values?: readonly number[];
  width?: number;
  height?: number;
  label?: string;
  className?: string;
}) {
  const source: readonly SparklinePoint[] =
    points ??
    (values ?? []).map((bps, index) => ({ t: index, bps })).filter((p) => Number.isFinite(p.bps));
  const pts = finitePoints(source).sort((a, b) => a.t - b.t);
  if (pts.length === 0) return null;

  const d = sparklinePath(pts, width, height);
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const summary = `${label}: ${(first.bps / 100).toFixed(2)}% to ${(last.bps / 100).toFixed(2)}%`;
  const bpsValues = pts.map((p) => p.bps);
  const yMax = Math.max(...bpsValues, 10_000);
  const yMin = Math.min(...bpsValues, 10_000);
  const innerH = Math.max(1, height - PAD * 2);

  return (
    <span className={className ? `coverage-sparkline ${className}` : "coverage-sparkline"}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={summary}
      >
        {yMin < 10_000 && yMax > 10_000 ? (
          <line
            x1={PAD}
            y1={PAD + innerH / 2}
            x2={width - PAD}
            y2={PAD + innerH / 2}
            stroke="var(--ok)"
            strokeWidth="1"
            strokeDasharray="2 2"
            opacity="0.7"
          />
        ) : null}
        {pts.length === 1 ? (
          <circle cx={width / 2} cy={height / 2} r={2} fill="var(--sea)" />
        ) : (
          <path
            d={d}
            fill="none"
            stroke="var(--sea)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </span>
  );
}

export const Sparkline = CoverageSparkline;
export default CoverageSparkline;
