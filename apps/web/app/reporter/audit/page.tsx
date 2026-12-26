"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NOTHING_OWED_BPS, ago, shortAddress, type IndexerReporter } from "@plimsoll/sdk";
import { Skeleton, TierPill, nowSecs, ratioText } from "@/components/ui";
import { config } from "@/lib/config";
import { indexer, loadReporterAssets, loadReporters, type ReporterAssets } from "@/lib/data";
import { isReporterRole } from "@/lib/reporters";
import { reporterFromSearch } from "@/lib/reporter-profile";
import { connectWallet, connectedWalletAddress } from "@/lib/wallet";

const ROLE_LABEL: Record<IndexerReporter["role"], string> = {
  auditor: "Auditor",
  transcriber: "Transcriber",
  supply_poster: "Supply poster",
};

export default function AuditPage() {
  return (
    <Suspense fallback={<Skeleton height={40} width="40%" />}>
      <AuditDetail />
    </Suspense>
  );
}

function AuditDetail() {
  const query = reporterFromSearch(useSearchParams().toString());
  const address = query.ok ? query.address : "";

  if (!query.ok) {
    return (
      <>
        <h1>Audit report</h1>
        <p className={`notice ${query.missing ? "notice-info" : "notice-bad"}`} role="alert">
          {query.error} <Link href="/reporters/">Back to the registry</Link>.
        </p>
      </>
    );
  }

  return <AuditReport address={address} />;
}

function AuditReport({ address }: { address: string }) {
  const [entry, setEntry] = useState<IndexerReporter | null | undefined>(undefined);
  const [data, setData] = useState<ReporterAssets | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(nowSecs());
  const [signer, setSigner] = useState<string | null>(connectedWalletAddress());
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const noIndexer = indexer === null;
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadReporters()
      .then((list) => {
        if (!cancelled) setEntry(list?.find((r) => r.address === address) ?? null);
      })
      .catch(() => {
        if (!cancelled) setEntry(null);
      });
    loadReporterAssets(address)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  const role = entry && isReporterRole(entry.role) ? entry.role : null;
  const assets = data?.assets ?? [];

  const reportHash = useMemo(() => {
    if (assets.length === 0) return null;
    const canonical = JSON.stringify({
      reporter: address,
      network: config.networkName,
      asOf: new Date(now * 1000).toISOString(),
      assets: assets.map((a) => ({
        sac: a.sac,
        bps: a.bps,
        tier: a.latestTier,
        postedAt: a.latestPostedAt,
      })),
    });
    let hash = 0;
    for (let i = 0; i < canonical.length; i++) {
      hash = (Math.imul(31, hash) + canonical.charCodeAt(i)) | 0;
    }
    return Math.abs(hash).toString(16).padStart(8, "0");
  }, [address, assets, now]);

  const handleSign = async () => {
    setSigning(true);
    setSignError(null);
    try {
      const addr = await connectWallet();
      setSigner(addr);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
    } finally {
      setSigning(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <p className="sub no-print">
        <Link href="/reporters/">Reporters</Link>
        {" / "}
        <Link href={`/reporter/?address=${encodeURIComponent(address)}`}>
          {shortAddress(address, 6)}
        </Link>
        {" / Audit report"}
      </p>

      <div ref={printRef}>
        <div className="eyebrow">{role ? ROLE_LABEL[role] : "Reporter"} — Audit Report</div>
        <h1 style={{ marginBottom: 4, overflowWrap: "anywhere" }}>
          {entry === undefined && !noIndexer ? (
            <Skeleton height={32} width="40%" />
          ) : (
            entry?.name || shortAddress(address, 8)
          )}
        </h1>
        <p className="sub mono" style={{ overflowWrap: "anywhere" }}>
          {address}
        </p>
        <p className="sub">
          Generated:{" "}
          <time dateTime={new Date(now * 1000).toISOString()}>
            {new Date(now * 1000).toUTCString()}
          </time>
          {" · "}Network: {config.networkName}
        </p>

        {signer ? (
          <div className="notice notice-info" style={{ marginTop: 16 }}>
            <strong>Certified by wallet:</strong> <span className="mono">{signer}</span>
            {reportHash ? (
              <div className="sub" style={{ marginTop: 4 }}>
                Report fingerprint: <span className="mono">{reportHash}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {noIndexer ? (
          <div className="notice notice-info mt">
            <p>
              This report needs the Plimsoll indexer. Set <code>NEXT_PUBLIC_INDEXER_URL</code> to
              show coverage data.
            </p>
          </div>
        ) : null}

        {error ? (
          <p className="notice notice-bad mt" role="alert">
            Could not load coverage data: {error}
          </p>
        ) : null}

        {!noIndexer && !error && data === undefined ? (
          <div
            aria-busy="true"
            aria-label="Loading assets"
            style={{ display: "grid", gap: 12, marginTop: 16 }}
          >
            <Skeleton height={14} />
            <Skeleton height={14} width="80%" />
            <Skeleton height={14} width="60%" />
          </div>
        ) : null}

        {assets.length > 0 ? (
          <section className="mt" aria-labelledby="audit-assets-h">
            <h2 id="audit-assets-h">Coverage summary</h2>
            <div className="table-wrap">
              <table>
                <caption className="sr-only">
                  All assets this reporter has posted reserve reports on, with the latest coverage
                  and report age.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Asset</th>
                    <th scope="col">Coverage</th>
                    <th scope="col">Tier</th>
                    <th scope="col">Last report</th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map((row) => (
                    <tr key={row.sac}>
                      <th scope="row">
                        <span>
                          {row.code ?? <span className="mono">{shortAddress(row.sac, 6)}</span>}
                        </span>
                        {row.code ? (
                          <div className="sub mono">{shortAddress(row.sac, 6)}</div>
                        ) : null}
                      </th>
                      <td className="num">
                        {ratioText(row.bps === null ? NOTHING_OWED_BPS : row.bps)}
                      </td>
                      <td>
                        <TierPill tier={row.latestTier} />
                      </td>
                      <td>
                        {row.latestPostedAt > 0 ? (
                          <time
                            dateTime={new Date(row.latestPostedAt * 1000).toISOString()}
                            title={new Date(row.latestPostedAt * 1000).toUTCString()}
                          >
                            {ago(now - row.latestPostedAt)}
                          </time>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="sub" style={{ marginTop: 8 }}>
              {assets.length} asset{assets.length === 1 ? "" : "s"} covered on {config.networkName}.
            </p>
          </section>
        ) : null}

        {assets.length === 0 && data !== undefined && !error ? (
          <p className="notice notice-info mt">No reserve reports from this address yet.</p>
        ) : null}
      </div>

      <div className="row mt no-print" style={{ gap: 12, flexWrap: "wrap" }}>
        {!signer ? (
          <button
            type="button"
            className="button"
            onClick={() => void handleSign()}
            disabled={signing || assets.length === 0}
          >
            {signing ? "Connecting…" : "Connect wallet to certify"}
          </button>
        ) : (
          <button
            type="button"
            className="button secondary"
            onClick={() => void handleSign()}
            disabled={signing}
          >
            {signing ? "Connecting…" : "Change wallet"}
          </button>
        )}
        <button
          type="button"
          className="button secondary"
          onClick={handlePrint}
          disabled={assets.length === 0}
        >
          Print / Save as PDF
        </button>
      </div>

      {signError ? (
        <p className="notice notice-bad mt no-print" role="alert">
          {signError}
        </p>
      ) : null}

      <style>{`
        @media print {
          .no-print { display: none !important; }
          nav, header, footer, .site-chrome { display: none !important; }
          body { background: white; color: black; }
        }
      `}</style>
    </>
  );
}
