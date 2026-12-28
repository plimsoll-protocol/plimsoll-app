"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChartTooltip } from "@/components/ChartTooltip";
import {
  barIndexAt,
  clampTooltipX,
  formatCount,
  formatPercent,
  nextKeyboardIndex,
  pieSliceIndexAt,
} from "@/lib/chart-tooltip";

export interface BarDataPoint {
  label: string;
  value: number;
}

interface ActivePoint {
  index: number;
  x: number;
  y: number;
}

const BAR_PAD = { top: 20, right: 12, bottom: 40, left: 50 };

function cssVar(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function ChartBar({ data, height = 280 }: { data: BarDataPoint[]; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const [active, setActive] = useState<ActivePoint | null>(null);
  const activeIndex = active?.index ?? null;
  const activePoint = active ? data[active.index] : undefined;

  useEffect(() => {
    if (image) return;
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;
    const setup = setupCanvas(canvas, height);
    if (!setup) return;
    const { ctx, width } = setup;

    const padding = BAR_PAD;
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    const maxValue = Math.max(...data.map((d) => d.value), 1);
    const barWidth = Math.max(2, chartWidth / Math.max(1, data.length) - 4);

    ctx.clearRect(0, 0, width, height);

    if (activeIndex !== null && data.length > 0) {
      const slot = chartWidth / data.length;
      ctx.fillStyle = cssVar("--sea-bg", "#e5eef5");
      ctx.fillRect(padding.left + activeIndex * slot, padding.top, slot, chartHeight);
    }

    const fontSize = 11;
    ctx.font = `${fontSize}px var(--sans)`;
    ctx.fillStyle = cssVar("--ink-3", "#6f7b87");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    data.forEach((d, i) => {
      const slot = chartWidth / Math.max(1, data.length);
      const x = padding.left + i * slot + slot / 2;
      const barHeight = (d.value / maxValue) * chartHeight;
      const y = padding.top + chartHeight - barHeight;
      const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
      gradient.addColorStop(0, cssVar("--sea", "#1d4e73"));
      gradient.addColorStop(1, cssVar("--sea-bg", "#e5eef5"));
      ctx.fillStyle = gradient;
      ctx.fillRect(x - barWidth / 2, y, barWidth, barHeight);

      if (d.value > 0) {
        ctx.fillStyle = cssVar("--ink", "#0f1d2b");
        ctx.fillText(d.value.toString(), x, y - 16);
      }

      ctx.fillStyle = cssVar("--ink-3", "#6f7b87");
      ctx.fillText(d.label, x, padding.top + chartHeight + 6);
    });

    ctx.strokeStyle = cssVar("--line", "#e2ddd3");
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, padding.top + chartHeight);
    ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
    ctx.stroke();
  }, [data, height, activeIndex]);

  const pointAt = (index: number): ActivePoint | null => {
    const datum = data[index];
    const canvas = canvasRef.current;
    if (!datum || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || containerRef.current?.clientWidth || 600;
    const chartWidth = Math.max(1, width - BAR_PAD.left - BAR_PAD.right);
    const chartHeight = Math.max(1, height - BAR_PAD.top - BAR_PAD.bottom);
    const maxValue = Math.max(...data.map((d) => d.value), 1);
    const slot = chartWidth / Math.max(1, data.length);
    const x = BAR_PAD.left + index * slot + slot / 2;
    const y = BAR_PAD.top + chartHeight - (datum.value / maxValue) * chartHeight;
    return { index, x: clampTooltipX(x, width), y };
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 600;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const chartWidth = width - BAR_PAD.left - BAR_PAD.right;
    const chartHeight = height - BAR_PAD.top - BAR_PAD.bottom;
    if (y < BAR_PAD.top || y > BAR_PAD.top + chartHeight) {
      setActive(null);
      return;
    }
    const index = barIndexAt(x, BAR_PAD.left, chartWidth, data.length);
    setActive(index >= 0 ? pointAt(index) : null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const next = nextKeyboardIndex(event.key, activeIndex ?? -1, data.length);
    if (next === null) return;
    event.preventDefault();
    setActive(next < 0 ? null : pointAt(next));
  };

  return (
    <div className="chart-canvas" ref={containerRef}>
      <canvas
        ref={canvasRef}
        role="img"
        tabIndex={0}
        aria-label="Bar chart of reports per day. Use the left and right arrow keys to read exact values."
        aria-describedby={activePoint ? tooltipId : undefined}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => {
          if (!active) setActive(pointAt(0));
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      />
      {active && activePoint ? (
        <ChartTooltip
          id={tooltipId}
          x={active.x}
          y={active.y}
          placement={active.y < 70 ? "below" : "above"}
        >
          <span className="chart-tooltip-title">{activePoint.label}</span>
          <span className="chart-tooltip-value">{formatCount(activePoint.value)}</span>
        </ChartTooltip>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {active && activePoint ? `${activePoint.label}: ${formatCount(activePoint.value)}` : ""}
      </span>
    </div>
  );
}

export function ChartPie({
  data,
  height = 280,
  ariaLabel = "Pie chart of tier distribution",
  image,
}: {
  data: { label: string; value: number; color: string }[];
  height?: number;
  ariaLabel?: string;
  image?: ChartImageSource;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const [active, setActive] = useState<ActivePoint | null>(null);
  const activeIndex = active?.index ?? null;
  const activeDatum = active ? data[active.index] : undefined;
  const total = data.reduce((sum, d) => sum + d.value, 0);

  useEffect(() => {
    if (image) return;
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;
    const total = data.reduce((sum, d) => sum + d.value, 0);
    if (total <= 0) return;
    const setup = setupCanvas(canvas, height);
    if (!setup) return;
    const { ctx, width } = setup;

    const radius = Math.min(width, height) / 2 - 40;
    const centerX = width / 2;
    const centerY = height / 2;

    const sum = data.reduce((acc, d) => acc + d.value, 0);
    let startAngle = -Math.PI / 2;

    ctx.clearRect(0, 0, width, height);
    if (sum <= 0 || radius <= 0) return;

    const fontSize = 12;
    ctx.font = `${fontSize}px var(--sans)`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    data.forEach((d, i) => {
      const sliceAngle = (d.value / sum) * 2 * Math.PI;
      const endAngle = startAngle + sliceAngle;
      const sliceRadius = activeIndex === i ? radius + 4 : radius;

      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, sliceRadius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = cssColor(d.color);
      ctx.fill();

      const midAngle = startAngle + sliceAngle / 2;
      const labelX = centerX + Math.cos(midAngle) * (sliceRadius * 0.7);
      const labelY = centerY + Math.sin(midAngle) * (sliceRadius * 0.7);
      const percent = ((d.value / sum) * 100).toFixed(1);
      ctx.fillStyle = "#fff";
      ctx.fillText(`${d.label} ${percent}%`, labelX, labelY);

      startAngle = endAngle;
    });

    const legendY = centerY + radius + 20;
    const legendX = centerX - data.length * 60;
    ctx.font = `11px ${cssVar("--sans", "sans-serif")}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    data.forEach((d, i) => {
      const x = legendX + i * 120;
      ctx.fillStyle = cssColor(d.color);
      ctx.fillRect(x, legendY - 6, 12, 12);
      ctx.fillStyle = cssVar("--ink-2", "#44515f");
      ctx.fillText(`${d.label} (${d.value})`, x + 18, legendY);
    });
  }, [data, height, activeIndex]);

  const slicePointAt = (index: number): ActivePoint | null => {
    const datum = data[index];
    const canvas = canvasRef.current;
    if (!datum || !canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || containerRef.current?.clientWidth || 600;
    const radius = Math.min(width, height) / 2 - 40;
    const centerX = width / 2;
    const centerY = height / 2;
    const sum = data.reduce((acc, d) => acc + d.value, 0);
    if (sum <= 0 || radius <= 0) return null;

    let startAngle = -Math.PI / 2;
    let midAngle = startAngle;
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      if (!d) continue;
      const sliceAngle = (d.value / sum) * 2 * Math.PI;
      if (i === index) {
        midAngle = startAngle + sliceAngle / 2;
        break;
      }
      startAngle += sliceAngle;
    }
    const x = centerX + Math.cos(midAngle) * radius * 0.65;
    const y = centerY + Math.sin(midAngle) * radius * 0.65;
    return { index, x: clampTooltipX(x, width), y };
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || data.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 600;
    const radius = Math.min(width, height) / 2 - 40;
    const centerX = width / 2;
    const centerY = height / 2;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const index = pieSliceIndexAt(
      x,
      y,
      centerX,
      centerY,
      radius,
      data.map((d) => d.value),
    );
    setActive(index >= 0 ? slicePointAt(index) : null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const next = nextKeyboardIndex(event.key, activeIndex ?? -1, data.length);
    if (next === null) return;
    event.preventDefault();
    setActive(next < 0 ? null : slicePointAt(next));
  };

  return (
    <div className="chart-canvas" ref={containerRef}>
      <canvas
        ref={canvasRef}
        role="img"
        tabIndex={0}
        aria-label="Pie chart of tier distribution. Use the left and right arrow keys to read exact values."
        aria-describedby={activeDatum ? tooltipId : undefined}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => {
          if (!active) setActive(slicePointAt(0));
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      />
      {active && activeDatum ? (
        <ChartTooltip
          id={tooltipId}
          x={active.x}
          y={active.y}
          placement={active.y < 70 ? "below" : "above"}
        >
          <span className="chart-tooltip-title">{activeDatum.label}</span>
          <span className="chart-tooltip-value">
            {formatCount(activeDatum.value)} · {formatPercent(activeDatum.value, total)}
          </span>
        </ChartTooltip>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {active && activeDatum
          ? `${activeDatum.label}: ${formatCount(activeDatum.value)} (${formatPercent(activeDatum.value, total)})`
          : ""}
      </span>
    </div>
  );
}
