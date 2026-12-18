"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { shortAddress, type IndexerAsset, type IndexerReporter } from "@plimsoll/sdk";
import { Skeleton } from "@/components/ui";
import { indexer } from "@/lib/data";
import { reporterHref } from "@/lib/reporter-profile";

interface AssetDiversity {
  sac: string;
  code: string;
  issuer: string;
  uniqueReporters: number;
  reporters: string[];
}

function buildLeaderboard(assets: IndexerAsset[]): AssetDiversity[] {
  return assets
    .map((a) => {
      const unique = new Set(
        Object.values(a.reports)
          .filter(Boolean)
          .map((r) => r!.reporter),
      );
      return {
        sac: a.sac,
        code: a.code,
        issuer: a.issuer,
        uniqueReporters: unique.size,
        reporters: [...unique],
      };
    })
    .filter((a) => a.uniqueReporters > 0)
    .sort((a, b) => b.uniqueReporters - a.uniqueReporters);
}

export default function DiversityLeaderboardPage() {
  const [rows, setRows] = useState<AssetDiversity[] | null | undefined>(undefined);
  const [reporterNames, setReporterNames] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!indexer) {
      setRows(null);
      return;
    }
    Promise.all([indexer.listAssets(), indexer.reporters()])
      .then(([assets, reporters]: [IndexerAsset[], IndexerReporter[]]) => {
        setRows(buildLeaderboard(assets));
        const names = new Map<string, string>();
        for (const r of reporters) names.set(r.address, r.name || shortAddress(r.address, 6));
        setReporterNames(names);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
        setRows(null);
      });
  }, []);

  return (
    <>
      <p className="sub">
        <Link href="/reporters/">Reporters</Link> / Diversity leaderboard
      </p>
      <h1>Reporter diversity leaderboard</h1>
      <p className="sub mt">
        Assets ranked by the number of unique active reporters. Greater diversity means no single
        reporter is a single point of failure.
      </p>

      {error ? (
        <p className="notice notice-bad mt" role="alert">
          {error}
        </p>
      ) : rows === undefined ? (
        <div className="mt">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ marginBottom: 8 }}>
              <Skeleton height={32} width="100%" />
            </div>
          ))}
        </div>
      ) : rows === null ? (
        <p className="notice notice-info mt">
          No indexer is configured — reporter diversity data is not available.
        </p>
      ) : rows.length === 0 ? (
        <p className="notice notice-info mt">No assets with active reporters found.</p>
      ) : (
        <div className="mt" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: "6px 12px 6px 0", whiteSpace: "nowrap" }}>
                  #
                </th>
                <th style={{ textAlign: "left", padding: "6px 12px 6px 0" }}>Asset</th>
                <th
                  style={{ textAlign: "right", padding: "6px 0 6px 12px", whiteSpace: "nowrap" }}
                >
                  Unique reporters
                </th>
                <th style={{ textAlign: "left", padding: "6px 12px" }}>Reporters</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.sac} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td
                    className="sub"
                    style={{ padding: "8px 12px 8px 0", verticalAlign: "top" }}
                  >
                    {i + 1}
                  </td>
                  <td style={{ padding: "8px 12px 8px 0", verticalAlign: "top" }}>
                    <Link href={`/asset/?sac=${row.sac}`}>
                      <strong>{row.code}</strong>
                    </Link>
                    <br />
                    <span className="sub mono" style={{ fontSize: "0.75rem" }}>
                      {shortAddress(row.issuer, 6)}
                    </span>
                  </td>
                  <td
                    style={{
                      textAlign: "right",
                      padding: "8px 0 8px 12px",
                      verticalAlign: "top",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    <strong>{row.uniqueReporters}</strong>
                  </td>
                  <td style={{ padding: "8px 12px", verticalAlign: "top" }}>
                    <ul
                      style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 4 }}
                    >
                      {row.reporters.map((addr) => (
                        <li key={addr}>
                          <Link
                            href={reporterHref(addr)}
                            style={{ fontSize: "0.8125rem" }}
                          >
                            {reporterNames.get(addr) ?? shortAddress(addr, 6)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
