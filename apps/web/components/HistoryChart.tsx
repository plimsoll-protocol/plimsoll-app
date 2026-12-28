"use client";

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChartTooltip } from "./ChartTooltip";
import { ChartImage, type ChartImageSource } from "./charts/ChartImage";
import {
  clampTooltipX,
  formatBpsExact,
  formatUtcDate,
  formatUtcFull,
  nearestPointIndex,
  nextKeyboardIndex,
} from "@/lib/chart-tooltip";

function bpsPct(bps: number, decimals = 2): string {
  return `${(bps / 100).toFixed(decimals)}%`;
}

export interface HistoryPoint {
  /** Unix seconds (UTC). */
  t: number;
  bps: number;
}

const W = 640;
const H = 200;
const PAD = { top: 16, right: 16, bottom: 40, left: 52 };
const INNER_W = W - PAD.left - PAD.right;
const INNER_H = H - PAD.top - PAD.bottom;

interface ActivePoint {
  index: number;
  x: number;
  y: number;
}

export function HistoryChart({
  points,
  image,
}: {
  points: HistoryPoint[];
  /** A pre-rendered chart image, shown with a blur placeholder while it loads. */
  image?: ChartImageSource;
}) {
  if (image) {
    return (
      <div className="history-chart">
        <ChartImage
          src={image.src}
          alt={image.alt ?? "Coverage history chart (UTC)"}
          width={image.width ?? W}
          height={image.height ?? H}
          blurDataUrl={image.blurDataUrl}
        />
      </div>
    );
  }

  if (points.length === 0) return null;
  return <HistoryChartInner points={points} />;
}

function HistoryChartInner({ points }: { points: HistoryPoint[] }) {
  const tooltipId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<ActivePoint | null>(null);

  const minT = points[0]!.t;
  const maxT = points[points.length - 1]!.t;
  const maxBps = Math.max(...points.map((p) => p.bps), 10_000);
  const cappedMax = Math.min(maxBps, 15_000);

  const xOf = (t: number) =>
    maxT === minT ? PAD.left + INNER_W / 2 : PAD.left + ((t - minT) / (maxT - minT)) * INNER_W;

  const yOf = (bps: number) => PAD.top + INNER_H - (Math.min(bps, cappedMax) / cappedMax) * INNER_H;

  const xs = points.map((p) => xOf(p.t));

  const pathD = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.t).toFixed(1)},${yOf(p.bps).toFixed(1)}`)
    .join(" ");

  const areaD =
    pathD +
    ` L${xOf(maxT).toFixed(1)},${(PAD.top + INNER_H).toFixed(1)} L${xOf(minT).toFixed(1)},${(PAD.top + INNER_H).toFixed(1)} Z`;

  // Y axis ticks: 0%, 50%, 100%
  const yTicks = [0, 5000, 10000];

  // X axis ticks: up to 5 evenly spaced
  const tickCount = Math.min(points.length, 5);
  const xTickIndices =
    tickCount <= 1
      ? [0]
      : Array.from({ length: tickCount }, (_, i) =>
          Math.round((i / (tickCount - 1)) * (points.length - 1)),
        );

  const showPoint = (index: number) => {
    const point = points[index];
    const svg = svgRef.current;
    const box = containerRef.current;
    if (!point || !svg || !box) return;
    const svgRect = svg.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    const px = xOf(point.t);
    const py = yOf(point.bps);
    const left =
      svgRect.width > 0 && svgRect.height > 0
        ? svgRect.left - boxRect.left + (px / W) * svgRect.width
        : px;
    const top =
      svgRect.width > 0 && svgRect.height > 0
        ? svgRect.top - boxRect.top + (py / H) * svgRect.height
        : py;
    setActive({ index, x: clampTooltipX(left, boxRect.width || W), y: top });
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    const plotLeft = rect.left + (PAD.left / W) * rect.width;
    const plotRight = rect.left + ((PAD.left + INNER_W) / W) * rect.width;
    if (event.clientX < plotLeft || event.clientX > plotRight) {
      setActive(null);
      return;
    }
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const index = nearestPointIndex(xs, x);
    if (index >= 0) showPoint(index);
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const next = nextKeyboardIndex(event.key, active?.index ?? -1, points.length);
    if (next === null) return;
    event.preventDefault();
    if (next < 0) {
      setActive(null);
      return;
    }
    showPoint(next);
  };

  const activePoint = active ? points[active.index] : undefined;

  return (
    <div className="history-chart" ref={containerRef}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        tabIndex={0}
        aria-label="Coverage history chart (UTC). Hover the chart or use the left and right arrow keys to read exact values."
        aria-describedby={activePoint ? tooltipId : undefined}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => {
          if (!active) showPoint(0);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <defs>
          <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-line)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--chart-line)" stopOpacity="0.03" />
          </linearGradient>
          <clipPath id="chart-clip">
            <rect x={PAD.left} y={PAD.top} width={INNER_W} height={INNER_H} />
          </clipPath>
        </defs>

        {/* Y grid lines + labels */}
        {yTicks.map((bps) => {
          const y = yOf(bps).toFixed(1);
          return (
            <g key={bps}>
              <line
                x1={PAD.left}
                y1={y}
                x2={PAD.left + INNER_W}
                y2={y}
                stroke="var(--chart-grid)"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 6}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize="11"
                fill="var(--chart-axis)"
              >
                {bpsPct(bps, 0)}
              </text>
            </g>
          );
        })}

        {/* 100% backed reference line */}
        <line
          x1={PAD.left}
          y1={yOf(10_000).toFixed(1)}
          x2={PAD.left + INNER_W}
          y2={yOf(10_000).toFixed(1)}
          stroke="var(--chart-ref)"
          strokeWidth="1"
          strokeDasharray="4 3"
          opacity="0.6"
        />

        {/* Area fill */}
        <path d={areaD} fill="url(#chart-fill)" clipPath="url(#chart-clip)" />

        {/* Line */}
        <path
          d={pathD}
          fill="none"
          stroke="var(--chart-line)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          clipPath="url(#chart-clip)"
        />

        {/* Data points */}
        {points.map((p, i) => (
          <circle
            key={p.t}
            cx={xOf(p.t).toFixed(1)}
            cy={yOf(p.bps).toFixed(1)}
            r={active?.index === i ? 5 : 3}
            fill="var(--chart-point)"
          />
        ))}

        {/* X axis ticks */}
        {xTickIndices.map((idx) => {
          const p = points[idx]!;
          const x = xOf(p.t).toFixed(1);
          return (
            <text
              key={idx}
              x={x}
              y={PAD.top + INNER_H + 16}
              textAnchor="middle"
              fontSize="11"
              fill="var(--chart-axis)"
            >
              {formatUtcDate(p.t)}
            </text>
          );
        })}

        {/* X axis label — UTC marker */}
        <text
          x={PAD.left + INNER_W}
          y={PAD.top + INNER_H + 32}
          textAnchor="end"
          fontSize="10"
          fill="var(--chart-axis)"
        >
          UTC
        </text>

        {/* Axes */}
        <line
          x1={PAD.left}
          y1={PAD.top}
          x2={PAD.left}
          y2={PAD.top + INNER_H}
          stroke="var(--chart-grid)"
          strokeWidth="1"
        />
        <line
          x1={PAD.left}
          y1={PAD.top + INNER_H}
          x2={PAD.left + INNER_W}
          y2={PAD.top + INNER_H}
          stroke="var(--chart-grid)"
          strokeWidth="1"
        />
      </svg>
      {active && activePoint ? (
        <ChartTooltip
          id={tooltipId}
          x={active.x}
          y={active.y}
          placement={active.y < 70 ? "below" : "above"}
        >
          <span className="chart-tooltip-title">{formatUtcFull(activePoint.t)}</span>
          <span className="chart-tooltip-value">{formatBpsExact(activePoint.bps)}</span>
        </ChartTooltip>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {active && activePoint
          ? `${formatUtcFull(activePoint.t)}: ${formatBpsExact(activePoint.bps)}`
          : ""}
      </span>
    </div>
  );
}
