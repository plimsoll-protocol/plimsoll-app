"use client";

import { NOTHING_OWED_BPS, shortAddress } from "@plimsoll/sdk";

export interface DecayPoint {
  /** Asset SAC address. */
  sac: string;
  /** Asset ticker code, if known. */
  code: string | null;
  /** Latest coverage in basis points (null means no coverage known). */
  bps: number | null;
  /** Unix seconds when the last report was posted. */
  latestPostedAt: number;
}

const W = 640;
const H = 240;
const PAD = { top: 16, right: 16, bottom: 56, left: 52 };
const INNER_W = W - PAD.left - PAD.right;
const INNER_H = H - PAD.top - PAD.bottom;

function bpsPct(bps: number): string {
  return `${(bps / 100).toFixed(1)}%`;
}

function ageDays(nowSecs: number, postedAt: number): number {
  return Math.max(0, (nowSecs - postedAt) / 86400);
}

/** Bar chart showing coverage score decay (age since last post) per asset. */
export function DecayChart({ points, now }: { points: DecayPoint[]; now: number }) {
  if (points.length === 0) return null;

  const sorted = [...points].sort((a, b) => b.latestPostedAt - a.latestPostedAt);
  const maxAge = Math.max(...sorted.map((p) => ageDays(now, p.latestPostedAt)), 1);

  const barW = Math.max(2, Math.floor(INNER_W / sorted.length) - 2);
  const barSpacing = INNER_W / sorted.length;

  return (
    <figure
      aria-label="Score decay chart: days since last report per asset"
      style={{ margin: 0, overflowX: "auto" }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", maxWidth: W, height: "auto", display: "block" }}
        role="img"
        aria-hidden="true"
      >
        {/* Y-axis grid lines and labels */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = PAD.top + INNER_H * (1 - frac);
          const days = Math.round(maxAge * frac);
          return (
            <g key={frac}>
              <line
                x1={PAD.left}
                y1={y}
                x2={PAD.left + INNER_W}
                y2={y}
                stroke="var(--color-border, #e5e7eb)"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 6}
                y={y + 4}
                textAnchor="end"
                fontSize={11}
                fill="var(--color-text-sub, #6b7280)"
              >
                {days}d
              </text>
            </g>
          );
        })}

        {/* Y-axis label */}
        <text
          x={12}
          y={PAD.top + INNER_H / 2}
          textAnchor="middle"
          fontSize={11}
          fill="var(--color-text-sub, #6b7280)"
          transform={`rotate(-90, 12, ${PAD.top + INNER_H / 2})`}
        >
          Days since report
        </text>

        {/* Bars */}
        {sorted.map((point, i) => {
          const age = ageDays(now, point.latestPostedAt);
          const barH = Math.max(2, (age / maxAge) * INNER_H);
          const x = PAD.left + i * barSpacing + (barSpacing - barW) / 2;
          const y = PAD.top + INNER_H - barH;
          const bps = point.bps ?? NOTHING_OWED_BPS;
          const opacity = bps > 0 ? Math.min(1, bps / 10000) * 0.6 + 0.4 : 0.3;
          const label = point.code ?? shortAddress(point.sac, 4);

          return (
            <g key={point.sac}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={2}
                fill="var(--color-accent, #2563eb)"
                opacity={opacity}
              >
                <title>
                  {label}: {Math.round(age)} days since last report
                  {point.bps !== null ? `, coverage ${bpsPct(point.bps)}` : ""}
                </title>
              </rect>
              {sorted.length <= 20 ? (
                <text
                  x={x + barW / 2}
                  y={PAD.top + INNER_H + 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--color-text-sub, #6b7280)"
                  style={{ userSelect: "none" }}
                >
                  {label}
                </text>
              ) : null}
            </g>
          );
        })}

        {/* X axis baseline */}
        <line
          x1={PAD.left}
          y1={PAD.top + INNER_H}
          x2={PAD.left + INNER_W}
          y2={PAD.top + INNER_H}
          stroke="var(--color-border, #e5e7eb)"
          strokeWidth={1}
        />
      </svg>
      <figcaption
        style={{ fontSize: 12, color: "var(--color-text-sub, #6b7280)", marginTop: 4 }}
      >
        Each bar shows how many days have passed since this reporter last posted for that asset.
        Taller bars mean the report is older. Darker bars have higher current coverage.
      </figcaption>
    </figure>
  );
}
