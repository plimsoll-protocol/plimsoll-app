"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ago, bpsToPercent, tierLabel, tierFromName } from "@plimsoll/sdk";
import type { IndexerReport } from "@plimsoll/sdk";
import { ChartTooltip } from "@/components/ChartTooltip";
import { CopyButton, Skeleton, nowSecs } from "@/components/ui";
import { ChartPlaceholder } from "@/components/charts/ChartImage";
import {
  clampTooltipX,
  formatBpsExact,
  formatUtcFull,
  nearestPointIndex,
  nextKeyboardIndex,
} from "@/lib/chart-tooltip";
import {
  buildCsv,
  downloadCsv,
  filterByRange,
  parseDateRange,
  toHistoryRows,
  toISODate,
} from "@/lib/history";
import { indexer, loadAsset } from "@/lib/data";

export default function HistoryPage() {
  return (
    <Suspense fallback={<Skeleton height={40} width="40%" />}>
      <HistoryDetail />
    </Suspense>
  );
}

function HistoryDetail() {
  const params = useSearchParams();
  const router = useRouter();
  const sac = params.get("sac") ?? "";

  const range = useMemo(() => parseDateRange(params), [params]);

  const [fromInput, setFromInput] = useState(toISODate(range.from));
  const [toInput, setToInput] = useState(toISODate(range.to));
  const [reports, setReports] = useState<IndexerReport[] | null>(null);
  const [supply, setSupply] = useState<bigint | null>(null);
  const [code, setCode] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(nowSecs());

  useEffect(() => {
    if (!sac) return;
    if (!indexer) {
      // Not a synchronous state update — the effect is guarded by sac so this
      // path only runs once after mount.
      void Promise.resolve().then(() =>
        setError("History requires the Plimsoll indexer, which is not configured."),
      );
      return;
    }
    Promise.all([indexer.reportHistory(sac, 500), loadAsset(sac)])
      .then(([reps, asset]) => {
        setReports(reps);
        setSupply(asset?.supply?.amount ?? null);
        setCode(asset?.code ?? "");
        setNow(nowSecs());
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load history"));
  }, [sac]);

  const allRows = useMemo(() => (reports ? toHistoryRows(reports, supply) : []), [reports, supply]);
  const rows = useMemo(() => filterByRange(allRows, range), [allRows, range]);

  const applyRange = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("from", fromInput);
    url.searchParams.set("to", toInput);
    router.push(url.pathname + url.search);
  }, [fromInput, toInput, router]);

  const handleExport = () => {
    const csv = buildCsv(rows);
    const filename = `plimsoll-${code || sac.slice(0, 8)}-${toISODate(range.from)}-${toISODate(range.to)}.csv`;
    downloadCsv(csv, filename);
  };

  if (!sac) {
    return (
      <p className="notice notice-info">
        No asset selected. <Link href="/">Back to all assets</Link>.
      </p>
    );
  }
  if (error) {
    return (
      <p className="notice notice-bad" role="alert">
        {error}
      </p>
    );
  }
  if (reports === null) {
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <Skeleton height={40} width="30%" />
        <Skeleton height={300} />
      </div>
    );
  }

  return (
    <>
      <p className="sub">
        <Link href="/">All assets</Link> /{" "}
        <Link href={`/asset/?sac=${sac}`}>{code || sac.slice(0, 8)}</Link> / Coverage history
      </p>
      <h1>Coverage history{code ? ` — ${code}` : ""}</h1>
      <p className="sub">
        Reserve reports posted to the Plimsoll coverage ledger, most recent first. BPS is computed
        against the current circulating supply.
      </p>

      <div
        style={{
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "flex-end",
          marginTop: 16,
        }}
      >
        <label style={{ fontWeight: 600, fontSize: "0.93rem", display: "grid", gap: 4 }}>
          From
          <input
            type="date"
            value={fromInput}
            onChange={(e) => setFromInput(e.target.value)}
            style={{ width: 160 }}
            aria-label="Start date"
          />
        </label>
        <label style={{ fontWeight: 600, fontSize: "0.93rem", display: "grid", gap: 4 }}>
          To
          <input
            type="date"
            value={toInput}
            onChange={(e) => setToInput(e.target.value)}
            style={{ width: 160 }}
            aria-label="End date"
          />
        </label>
        <button type="button" onClick={applyRange} style={{ alignSelf: "flex-end" }}>
          Apply
        </button>
        <button
          type="button"
          className="secondary"
          onClick={handleExport}
          disabled={rows.length === 0}
          style={{ alignSelf: "flex-end" }}
          aria-label={`Export ${rows.length} rows as CSV`}
        >
          Export CSV
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="notice notice-info" style={{ marginTop: 16 }}>
          No reports in this range. Try a wider date range.
        </p>
      ) : (
        <>
          <p className="sub" style={{ marginTop: 8 }}>
            Showing {rows.length} report{rows.length !== 1 ? "s" : ""} from {toISODate(range.from)}{" "}
            to {toISODate(range.to)}.
          </p>
          <LazyHistoryChart rows={rows} />
          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Coverage</th>
                  <th scope="col">Tier</th>
                  <th scope="col">Reporter</th>
                  <th scope="col">Document</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    <td className="num">
                      {new Date(row.timestamp * 1000).toISOString().slice(0, 10)}
                      <div className="sub">{ago(now - row.timestamp)}</div>
                    </td>
                    <td className="num">
                      {row.bps !== null ? (bpsToPercent(row.bps) ?? "No supply") : "—"}
                    </td>
                    <td>
                      {(() => {
                        const t = tierFromName(row.tier);
                        return t !== undefined ? tierLabel(t) : row.tier;
                      })()}
                    </td>
                    <td className="mono" style={{ fontSize: "0.82rem" }}>
                      {row.reporter.slice(0, 8)}…{row.reporter.slice(-4)}{" "}
                      <CopyButton value={row.reporter} label="reporter address" variant="icon" />
                    </td>
                    <td>
                      {row.docUri.startsWith("https://") || row.docUri.startsWith("http://") ? (
                        <a href={row.docUri} target="_blank" rel="noreferrer">
                          Open
                        </a>
                      ) : (
                        <span className="sub" title={row.docUri}>
                          {row.docUri.slice(0, 20)}…
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

interface ChartRow {
  timestamp: number;
  bps: number | null;
}

/**
 * Wraps HistoryChart in an Intersection Observer so the SVG is only rendered
 * and computed once the container scrolls into the viewport. On SSR (and in
 * test environments where IntersectionObserver is unavailable) the chart is
 * rendered immediately.
 */
function LazyHistoryChart({ rows }: { rows: ChartRow[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} style={{ minHeight: 160 }}>
      {visible ? (
        <HistoryChart rows={rows} />
      ) : (
        <ChartPlaceholder height={160} label="Coverage history chart" />
      )}
    </div>
  );
}

interface PlottedRow extends ChartRow {
  bps: number;
}

interface ActivePoint {
  index: number;
  x: number;
  y: number;
}

function HistoryChart({ rows }: { rows: ChartRow[] }) {
  const withBps = rows.filter((r): r is PlottedRow => r.bps !== null);
  if (withBps.length === 0) return null;
  return <HistoryChartInner points={withBps} />;
}

function HistoryChartInner({ points }: { points: PlottedRow[] }) {
  const tooltipId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<ActivePoint | null>(null);

  const maxBps = Math.max(...points.map((r) => r.bps), 10_000);
  const minTs = Math.min(...points.map((r) => r.timestamp));
  const maxTs = Math.max(...points.map((r) => r.timestamp));
  const tsRange = maxTs - minTs || 1;

  const W = 600;
  const H = 160;
  const PAD = { top: 8, right: 16, bottom: 24, left: 48 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const cx = (ts: number) => PAD.left + ((ts - minTs) / tsRange) * plotW;
  const cy = (bps: number) => PAD.top + (1 - Math.min(bps, maxBps) / maxBps) * plotH;
  const xs = points.map((r) => cx(r.timestamp));

  const pointsAttr = points.map((r) => `${cx(r.timestamp).toFixed(1)},${cy(r.bps).toFixed(1)}`);
  const polyline = pointsAttr.join(" ");
  const y100 = cy(10_000);
  const activePoint = active ? points[active.index] : undefined;

  const showPoint = (index: number) => {
    const point = points[index];
    const svg = svgRef.current;
    const box = containerRef.current;
    if (!point || !svg || !box) return;
    const svgRect = svg.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    const px = cx(point.timestamp);
    const py = cy(point.bps);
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
    const plotRight = rect.left + ((PAD.left + plotW) / W) * rect.width;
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

  return (
    <div className="chart chart-plot" ref={containerRef} style={{ maxWidth: W, marginTop: 16 }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", display: "block" }}
        role="img"
        tabIndex={0}
        aria-label="Coverage BPS over time. Hover the chart or use the left and right arrow keys to read exact values."
        aria-describedby={activePoint ? tooltipId : undefined}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => {
          if (!active) showPoint(0);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        {/* 100% reference line */}
        {y100 >= PAD.top && y100 <= PAD.top + plotH ? (
          <line
            x1={PAD.left}
            y1={y100}
            x2={W - PAD.right}
            y2={y100}
            stroke="var(--chart-ref)"
            strokeWidth="1"
            strokeDasharray="4 2"
            opacity="0.6"
          />
        ) : null}
        {/* Axes */}
        <line
          x1={PAD.left}
          y1={PAD.top}
          x2={PAD.left}
          y2={PAD.top + plotH}
          stroke="var(--chart-grid)"
          strokeWidth="1"
        />
        <line
          x1={PAD.left}
          y1={PAD.top + plotH}
          x2={W - PAD.right}
          y2={PAD.top + plotH}
          stroke="var(--chart-grid)"
          strokeWidth="1"
        />
        {/* Y-axis label */}
        <text
          x={PAD.left - 6}
          y={PAD.top + plotH / 2}
          textAnchor="end"
          fontSize="10"
          fill="var(--chart-axis)"
          dominantBaseline="middle"
        >
          BPS
        </text>
        {/* Data line */}
        <polyline
          points={polyline}
          fill="none"
          stroke="var(--chart-line)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Dots */}
        {points.map((r, i) => (
          <circle
            key={i}
            cx={cx(r.timestamp)}
            cy={cy(r.bps)}
            r={active?.index === i ? 4.5 : 3}
            fill="var(--chart-point)"
          />
        ))}
      </svg>
      {active && activePoint ? (
        <ChartTooltip
          id={tooltipId}
          x={active.x}
          y={active.y}
          placement={active.y < 70 ? "below" : "above"}
        >
          <span className="chart-tooltip-title">{formatUtcFull(activePoint.timestamp)}</span>
          <span className="chart-tooltip-value">{formatBpsExact(activePoint.bps)}</span>
        </ChartTooltip>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {active && activePoint
          ? `${formatUtcFull(activePoint.timestamp)}: ${formatBpsExact(activePoint.bps)}`
          : ""}
      </span>
    </div>
  );
}
