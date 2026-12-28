/** Formatting and hit-testing helpers shared by hoverable charts. */

export function formatUtcDate(epochSecs: number): string {
  const d = new Date(epochSecs * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${mm}/${dd}`;
}

export function formatUtcFull(epochSecs: number): string {
  return new Date(epochSecs * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

/** Exact coverage value, for example "102.00% (10,200 bps)". */
export function formatBpsExact(bps: number): string {
  return `${(bps / 100).toFixed(2)}% (${bps.toLocaleString("en-US")} bps)`;
}

/** Exact numeric display for chart counts and totals. */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return Number.isInteger(value) ? value.toLocaleString("en-US") : String(value);
}

/** Share of a total as a two-decimal percentage. */
export function formatPercent(value: number, total: number): string {
  if (total <= 0) return "0.00%";
  return `${((value / total) * 100).toFixed(2)}%`;
}

/** Index of the x coordinate closest to `x`, or -1 for an empty list. */
export function nearestPointIndex(xs: readonly number[], x: number): number {
  if (xs.length === 0) return -1;
  let best = 0;
  let bestDistance = Math.abs((xs[0] ?? 0) - x);
  for (let i = 1; i < xs.length; i++) {
    const distance = Math.abs((xs[i] ?? x) - x);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

/** Index of the bar slot at an x coordinate inside the plot, or -1 outside it. */
export function barIndexAt(
  x: number,
  paddingLeft: number,
  chartWidth: number,
  count: number,
): number {
  if (count <= 0 || chartWidth <= 0) return -1;
  if (x < paddingLeft || x > paddingLeft + chartWidth) return -1;
  const slot = chartWidth / count;
  return Math.min(count - 1, Math.max(0, Math.floor((x - paddingLeft) / slot)));
}

/** Index of the pie slice at a point, or -1 outside the pie or for an empty total. */
export function pieSliceIndexAt(
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  radius: number,
  values: readonly number[],
): number {
  const dx = x - centerX;
  const dy = y - centerY;
  if (dx * dx + dy * dy > radius * radius) return -1;
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return -1;

  // Slices start at 12 o'clock (-PI/2) and run clockwise.
  let angle = Math.atan2(dy, dx) + Math.PI / 2;
  if (angle < 0) angle += Math.PI * 2;
  let end = 0;
  for (let i = 0; i < values.length; i++) {
    end += ((values[i] ?? 0) / total) * Math.PI * 2;
    if (angle < end) return i;
  }
  return values.length - 1;
}

/** Keep a centred tooltip inside the chart width. */
export function clampTooltipX(x: number, containerWidth: number, margin = 100): number {
  if (containerWidth <= margin * 2) return containerWidth / 2;
  return Math.min(Math.max(x, margin), containerWidth - margin);
}

/**
 * Next active index for an arrow-key press. Returns null when the key is not a
 * navigation key, -1 for Escape, and clamps at the ends with wrap-around.
 */
export function nextKeyboardIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return current < 0 ? 0 : (current + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return current < 0 ? count - 1 : (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "Escape":
      return -1;
    default:
      return null;
  }
}
