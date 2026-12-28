"use client";

import { useEffect, useMemo, useReducer, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  chartPlaceholderDataUri,
  cssUrl,
  imageReducer,
  imageStatusText,
  initialImageState,
  safeImageSrc,
  type ImageLoadState,
  type ImagePhase,
} from "@/lib/progressive-image";

/** A chart image and the low-quality placeholder shown while it loads. */
export interface ChartImageSource {
  src: string;
  /** A smaller version of the chart, usually an inline data URI. */
  blurDataUrl?: string;
  /** Intrinsic width, used for the aspect ratio. Default 640. */
  width?: number;
  /** Intrinsic height, used for the aspect ratio. Default 280. */
  height?: number;
  /** Overrides the default accessible name. */
  alt?: string;
}

export interface ChartImageProps {
  /** Image URL. A data URI or a same-origin path; anything else shows the empty state. */
  src?: string | null;
  /** Accessible name for the chart. */
  alt: string;
  width?: number;
  height?: number;
  /** Placeholder image. Generated from the chart palette when omitted. */
  blurDataUrl?: string;
  /** Blur radius for the placeholder. Default 16px. */
  blurPx?: number;
  /** Load eagerly instead of lazily, for an image above the fold. */
  priority?: boolean;
  sizes?: string;
  className?: string;
  /** Message shown when the image fails. */
  errorMessage?: string;
  /** Shown when no usable `src` was supplied. */
  fallback?: ReactNode;
  onLoad?: () => void;
  onError?: (message: string) => void;
}

const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 280;
const DEFAULT_BLUR_PX = 16;
const DEFAULT_ERROR = "The chart image could not be loaded.";

interface ChartImageFrameProps {
  src?: string | undefined;
  alt: string;
  width: number;
  height: number;
  placeholder: string;
  blurPx: number;
  phase: ImagePhase;
  attempt: number;
  priority: boolean;
  sizes?: string;
  className?: string;
  errorMessage: string;
  fallback?: ReactNode;
  onLoad: () => void;
  onError: () => void;
  onRetry: () => void;
}

function frameClass(className?: string, modifier?: string): string {
  return ["chart-image", modifier, className].filter(Boolean).join(" ");
}

/**
 * The presentational half of {@link ChartImage}: it renders one image state.
 * Kept separate so every state (including error and empty) can be rendered and
 * tested without a browser.
 */
export function ChartImageFrame({
  src,
  alt,
  width,
  height,
  placeholder,
  blurPx,
  phase,
  attempt,
  priority,
  sizes,
  className,
  errorMessage,
  fallback,
  onLoad,
  onError,
  onRetry,
}: ChartImageFrameProps) {
  const ratio = `${width} / ${height}`;
  const imageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const image = imageRef.current;
    // A cached image can finish before React attaches onLoad. Its completion is
    // still visible here, so the fade-in does not stay stuck at opacity zero.
    if (phase === "loading" && image?.complete && image.naturalWidth > 0) onLoad();
  }, [phase, onLoad]);

  if (!src) {
    return (
      <div
        className={frameClass(className, "chart-image--empty")}
        style={{ aspectRatio: ratio }}
        role="img"
        aria-label={`${alt} (no image available)`}
      >
        {fallback ?? <p className="chart-image__empty-text">No chart image available.</p>}
      </div>
    );
  }

  const placeholderStyle: CSSProperties = {
    backgroundImage: cssUrl(placeholder),
    filter: `blur(${blurPx}px)`,
  };
  const status = imageStatusText(phase, alt);

  return (
    <div
      className={frameClass(className)}
      style={{ aspectRatio: ratio }}
      data-phase={phase}
      aria-busy={phase === "loading"}
    >
      <div className="chart-image__placeholder" style={placeholderStyle} aria-hidden="true" />
      {/* next/image adds no optimization to a static export with images.unoptimized,
          and this element needs its own load, error and retry states. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={`${src}-${attempt}`}
        ref={imageRef}
        className="chart-image__img"
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        sizes={sizes}
        data-loaded={phase === "loaded"}
        onLoad={onLoad}
        onError={onError}
      />
      {phase === "loading" ? <span className="chart-image__loading" aria-hidden="true" /> : null}
      <span className="sr-only" role="status" aria-live="polite">
        {status}
      </span>
      {phase === "error" ? (
        <div className="chart-image__error" role="alert">
          <p>{errorMessage}</p>
          <button type="button" className="secondary chart-image__retry" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * An image for a chart that fades in over a blurred placeholder.
 *
 * The placeholder is visible from the first paint, so a slow chart image never
 * leaves a blank card. A failed load keeps the placeholder in place and offers
 * a retry; a missing or unsafe source renders an empty state instead.
 *
 * @example
 * ```tsx
 * <ChartImage src="/charts/coverage.png" alt="Coverage history" width={640} height={280} />
 * ```
 */
export function ChartImage({
  src,
  alt,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
  blurDataUrl,
  blurPx = DEFAULT_BLUR_PX,
  priority = false,
  sizes,
  className,
  errorMessage = DEFAULT_ERROR,
  fallback,
  onLoad,
  onError,
}: ChartImageProps) {
  const resolved = safeImageSrc(src);
  const [state, dispatch] = useReducer(imageReducer, resolved ?? null, initialImageState);
  const activeSrc = useRef(resolved ?? null);

  useEffect(() => {
    if (activeSrc.current === (resolved ?? null)) return;
    activeSrc.current = resolved ?? null;
    dispatch({ type: "reset", src: resolved ?? null });
  }, [resolved]);

  const viewState: ImageLoadState =
    state.src === (resolved ?? null) ? state : initialImageState(resolved ?? null);
  const placeholder = useMemo(
    () => safeImageSrc(blurDataUrl) ?? chartPlaceholderDataUri({ width, height, seed: 11 }),
    [blurDataUrl, width, height],
  );

  return (
    <ChartImageFrame
      src={resolved}
      alt={alt}
      width={width}
      height={height}
      placeholder={placeholder}
      blurPx={blurPx}
      phase={viewState.phase}
      attempt={viewState.attempt}
      priority={priority}
      sizes={sizes}
      className={className}
      errorMessage={errorMessage}
      fallback={fallback}
      onLoad={() => {
        dispatch({ type: "load" });
        onLoad?.();
      }}
      onError={() => {
        dispatch({ type: "error", message: errorMessage });
        onError?.(errorMessage);
      }}
      onRetry={() => dispatch({ type: "retry" })}
    />
  );
}

/** A blurred chart silhouette, used while a chart is being prepared or scrolled into view. */
export function ChartPlaceholder({
  width = DEFAULT_WIDTH,
  height = 160,
  label = "Chart",
  className,
}: {
  width?: number;
  height?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={["chart-placeholder", className].filter(Boolean).join(" ")}
      style={{ aspectRatio: `${width} / ${height}` }}
      role="img"
      aria-label={`${label} loading`}
    >
      <div
        className="chart-placeholder__blur"
        style={{ backgroundImage: cssUrl(chartPlaceholderDataUri({ width, height, seed: 11 })) }}
        aria-hidden="true"
      />
    </div>
  );
}
