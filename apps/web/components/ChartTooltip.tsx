"use client";

import type { ReactNode } from "react";

/**
 * Floating tooltip shared by SVG and canvas charts. Position is in CSS pixels
 * inside the chart's relatively positioned wrapper.
 */
export function ChartTooltip({
  id,
  x,
  y,
  placement = "above",
  children,
}: {
  id: string;
  x: number;
  y: number;
  placement?: "above" | "below";
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      role="tooltip"
      className={placement === "below" ? "chart-tooltip chart-tooltip-below" : "chart-tooltip"}
      style={{ left: x, top: y }}
    >
      {children}
    </div>
  );
}
