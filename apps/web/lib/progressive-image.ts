/**
 * Helpers for progressively loading chart images: a blurred placeholder that
 * is shown until the real image arrives, and the small state machine that
 * drives the fade-in, retry and error states.
 *
 * Placeholders are generated as inline SVG data URIs, so the static export
 * needs no extra image files and the CSP `img-src data:` rule covers them.
 */

/** How a chart image is currently loading. */
export type ImagePhase = "idle" | "loading" | "loaded" | "error";

/** State of one chart image. */
export interface ImageLoadState {
  phase: ImagePhase;
  /** How many times the caller has asked for a reload. */
  attempt: number;
  src: string | null;
  error: string | null;
}

/** Events that move a chart image between phases. */
export type ImageEvent =
  | { type: "load" }
  | { type: "error"; message?: string }
  | { type: "retry" }
  | { type: "reset"; src: string | null };

/** Options for {@link chartPlaceholderSvg}. */
export interface ChartPlaceholderOptions {
  /** Placeholder width in pixels. Default 640. */
  width?: number;
  /** Placeholder height in pixels. Default 280. */
  height?: number;
  /** Number of bars in the silhouette. Default 12. */
  bars?: number;
  /** Bar colour. Default a light sea blue that reads on both themes. */
  color?: string;
  /** Gridline colour. Default a neutral grey. */
  grid?: string;
  /** Seed for the bar heights, so a chart always gets the same placeholder. */
  seed?: number;
}

const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 280;
const DEFAULT_BARS = 12;
const DEFAULT_COLOR = "#8cc4ef";
const DEFAULT_GRID = "#8c877d";

const clampInt = (
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number => {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.floor(value), min), max);
};

const safeColor = (value: string | undefined, fallback: string): string =>
  value && /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : fallback;

/** A deterministic pseudo-random sequence, so a seed always draws one shape. */
function seededHeights(count: number, seed: number): number[] {
  let state = seed >>> 0 || 1;
  const heights: number[] = [];
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    heights.push(0.28 + (state / 0xffff_ffff) * 0.72);
  }
  return heights;
}

/**
 * An SVG silhouette of a chart, used as the blurred placeholder behind a real
 * chart image. It is deliberately small and flat: the browser blurs it and it
 * is never read as content.
 */
export function chartPlaceholderSvg(options: ChartPlaceholderOptions = {}): string {
  const width = clampInt(options.width, DEFAULT_WIDTH, 1, 4_096);
  const height = clampInt(options.height, DEFAULT_HEIGHT, 1, 4_096);
  const bars = clampInt(options.bars, DEFAULT_BARS, 3, 40);
  const color = safeColor(options.color, DEFAULT_COLOR);
  const grid = safeColor(options.grid, DEFAULT_GRID);
  const heights = seededHeights(bars, options.seed ?? 7);
  const baseline = height * 0.86;
  const top = height * 0.12;
  const slot = width / bars;
  const barWidth = Math.max(1, slot * 0.52);

  const columns = heights
    .map((ratio, index) => {
      const barHeight = (baseline - top) * ratio;
      const x = slot * index + (slot - barWidth) / 2;
      const y = baseline - barHeight;
      return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barWidth.toFixed(
        2,
      )}" height="${barHeight.toFixed(2)}" rx="${Math.min(4, barWidth / 2).toFixed(2)}"/>`;
    })
    .join("");

  const gridLines = [0.25, 0.5, 0.75]
    .map(
      (fraction) =>
        `<line x1="0" y1="${(top + (baseline - top) * fraction).toFixed(2)}" x2="${width}" y2="${(
          top +
          (baseline - top) * fraction
        ).toFixed(2)}" stroke="${grid}" stroke-width="1"/>`,
    )
    .join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">` +
    `<g opacity="0.18">${gridLines}</g>` +
    `<g fill="${color}" opacity="0.55">${columns}</g>` +
    `</svg>`
  );
}

/** {@link chartPlaceholderSvg} as a data URI that an `<img>` or CSS url accepts. */
export function chartPlaceholderDataUri(options: ChartPlaceholderOptions = {}): string {
  return `data:image/svg+xml,${encodeURIComponent(chartPlaceholderSvg(options))}`;
}

/**
 * Wraps a URL for a CSS `url(...)`, escaping characters that would end the
 * string early. Data URIs generated here are already encoded; this also makes
 * caller-supplied placeholders safe to interpolate.
 */
export function cssUrl(value: string): string {
  const escaped = value.replace(/[\\"'()#\s]/g, (character) => {
    const code = character.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
    return `%${code}`;
  });
  return `url("${escaped}")`;
}

/**
 * An image source the app may use, or undefined.
 *
 * The static export's CSP allows images from `'self'` and `data:` only, so
 * only image data URIs and same-origin paths pass. A `javascript:` URL, a
 * non-image data URI or a protocol-relative URL is refused.
 */
export function safeImageSrc(value: string | null | undefined): string | undefined {
  const src = value?.trim();
  if (!src) return undefined;
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml)[;,]/.test(src)) return src;
  if (src.startsWith("//")) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return undefined;
  return src;
}

/** The initial state for an image source. */
export function initialImageState(src: string | null = null): ImageLoadState {
  return { phase: src ? "loading" : "idle", attempt: 0, src, error: null };
}

/** Moves an image through its loading, loaded, retry and error phases. */
export function imageReducer(state: ImageLoadState, event: ImageEvent): ImageLoadState {
  switch (event.type) {
    case "load":
      return state.phase === "loaded" ? state : { ...state, phase: "loaded", error: null };
    case "error":
      return { ...state, phase: "error", error: event.message ?? "The image could not be loaded." };
    case "retry":
      return state.src
        ? { ...state, phase: "loading", attempt: state.attempt + 1, error: null }
        : state;
    case "reset":
      return initialImageState(event.src);
  }
}

/** Screen-reader status text for a phase. Errors are announced by the alert. */
export function imageStatusText(phase: ImagePhase, alt: string): string {
  switch (phase) {
    case "loading":
      return `Loading ${alt}…`;
    case "loaded":
      return `${alt} loaded.`;
    default:
      return "";
  }
}
