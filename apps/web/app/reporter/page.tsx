"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { NOTHING_OWED_BPS, ago, shortAddress, type IndexerReporter } from "@plimsoll/sdk";
import {
  CopyButton,
  ReporterVerificationBadge,
  Skeleton,
  TierPill,
  nowSecs,
  ratioText,
} from "@/components/ui";
import { EXTERNAL_REL, config, explorer } from "@/lib/config";
import {
  getContracts,
  indexer,
  loadReporterAssets,
  loadReporters,
  type ReporterAssets,
} from "@/lib/data";
import { isReporterRole } from "@/lib/reporters";
import { paginate, reporterAnalyticsHref, reporterFromSearch } from "@/lib/reporter-profile";
import { AnchorDisplay } from "@/components/AnchorDisplay";
import { DecayChart, type DecayPoint } from "@/components/DecayChart";
import { logger } from "@/lib/logger";
import { failTxToast, stageTxToast, startTxToast, succeedTxToast } from "@/lib/tx-toast";
import { connectWallet, signXdr } from "@/lib/wallet";

export default function ReporterPage() {
  return (
    <Suspense fallback={<Skeleton height={40} width="40%" />}>
      <ReporterDetail />
    </Suspense>
  );
}

/** Singular role label, for "Auditor" rather than the list heading "Auditors". */
const ROLE_LABEL: Record<IndexerReporter["role"], string> = {
  auditor: "Auditor",
  transcriber: "Transcriber",
  supply_poster: "Supply poster",
};

function ReporterDetail() {
  const query = reporterFromSearch(useSearchParams().toString());
  const address = query.ok ? query.address : "";

  return (
    <>
      <p className="sub">
        <Link href="/reporters/">Reporters</Link>
        {address ? <> / {shortAddress(address, 6)}</> : null}
        {address ? (
          <>
            {" · "}
            <Link href={reporterAnalyticsHref(address)}>Analytics</Link>
            {" · "}
            <Link href={`/reporter/audit/?address=${encodeURIComponent(address)}`}>
              Audit report
            </Link>
          </>
        ) : null}
      </p>
      {query.ok ? (
        <ReporterProfile key={address} address={address} />
      ) : (
        <>
          <h1>Reporter</h1>
          <p className={`notice ${query.missing ? "notice-info" : "notice-bad"}`} role="alert">
            {query.error} <Link href="/reporters/">Back to the registry</Link>.
          </p>
        </>
      )}
    </>
  );
}

function ReporterProfile({ address }: { address: string }) {
  const [entry, setEntry] = useState<IndexerReporter | null | undefined>(undefined);
  const [data, setData] = useState<ReporterAssets | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(nowSecs());
  const tableRef = useRef<HTMLDivElement>(null);
  const noIndexer = indexer === null;

  useEffect(() => {
    let cancelled = false;
    // The registry entry only adds a name and role to the page, so a failed
    // lookup leaves the asset list standing.
    loadReporters()
      .then((list) => {
        if (!cancelled) setEntry(list?.find((r) => r.address === address) ?? null);
      })
      .catch((err: unknown) => {
        logger.warn("Could not load the reporter registry", err);
        if (!cancelled) setEntry(null);
      });
    loadReporterAssets(address)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setNow(nowSecs());
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  const view = useMemo(() => (data ? paginate(data.assets, page) : null), [data, page]);

  const goTo = (next: number) => {
    setPage(next);
    // Keep keyboard and screen reader users at the list they are paging.
    tableRef.current?.focus();
  };

  const role = entry && isReporterRole(entry.role) ? entry.role : null;

  return (
    <>
      <div className="eyebrow">{role ? ROLE_LABEL[role] : "Reporter"}</div>
      <h1 style={{ marginBottom: 4, overflowWrap: "anywhere" }}>
        {entry === undefined && !noIndexer ? (
          <Skeleton height={32} width="40%" />
        ) : (
          entry?.name || shortAddress(address, 8)
        )}{" "}
        <ReporterVerificationBadge role={role} />
      </h1>
      <div className="sub" style={{ overflowWrap: "anywhere" }}>
        <span className="mono">{address}</span>{" "}
        <CopyButton value={address} label="reporter address" />
      </div>
      <p className="row mt" style={{ flexWrap: "wrap" }}>
        <Link className="button secondary" href={reporterAnalyticsHref(address)}>
          Analytics
        </Link>
        <a
          className="button secondary"
          href={explorer.account(address)}
          target="_blank"
          rel={EXTERNAL_REL}
        >
          View on Stellar Expert
        </a>
      </p>
      <AnchorDisplay name={entry?.name} />
      <IssuerDelegationSection address={address} />
      {entry === null && !noIndexer ? (
        <p className="notice notice-info mt">
          This address is not an active entry in the reporter registry on {config.networkName}. It
          may have been removed, or it may be an issuer signing its own reports.
        </p>
      ) : null}
      {entry === null && !noIndexer && data !== undefined && (data?.assets?.length ?? 0) > 0 ? (
        <p className="notice notice-bad mt" role="alert">
          This address has posted reserve reports before but is no longer registered, so it may have
          been banned or revoked by the registry admin.
        </p>
      ) : null}

      {data && data.assets.length > 0 ? (
        <section className="mt" aria-labelledby="decay-h">
          <h2 id="decay-h">Score decay since last report</h2>
          <p className="sub">
            How long ago this reporter last posted for each asset. A tall bar means the report is
            ageing without an update.
          </p>
          <DecayChart
            now={now}
            points={data.assets.map((a): DecayPoint => ({
              sac: a.sac,
              code: a.code ?? null,
              bps: a.bps ?? null,
              latestPostedAt: a.latestPostedAt,
            }))}
          />
        </section>
      ) : null}

      <section className="mt" aria-labelledby="assets-h">
        <div className="spread">
          <h2 id="assets-h" style={{ margin: 0 }}>
            Assets reported on
          </h2>
          {view && view.total > 0 ? (
            <span className="sub">
              {view.total} {view.total === 1 ? "asset" : "assets"}
            </span>
          ) : null}
        </div>
        <p className="sub">
          Every asset this {role ? ROLE_LABEL[role].toLowerCase() : "reporter"} has posted at least
          one reserve report on, with the asset&apos;s latest coverage.
        </p>

        {noIndexer ? (
          <div className="notice notice-info">
            <p>
              This list needs the Plimsoll indexer. The coverage ledger keeps only the latest report
              per tier for each asset, so the chain cannot list every asset an address has reported
              on.
            </p>
            <p>
              Set <code>NEXT_PUBLIC_INDEXER_URL</code> to an indexer&apos;s base URL and rebuild the
              site to show it here.
            </p>
          </div>
        ) : null}

        {error ? (
          <p className="notice notice-bad" role="alert">
            Could not load this reporter&apos;s assets: {error}
          </p>
        ) : null}

        {!noIndexer && !error && data === undefined ? (
          <div aria-busy="true" aria-label="Loading assets" style={{ display: "grid", gap: 12 }}>
            <Skeleton height={14} />
            <Skeleton height={14} width="80%" />
            <Skeleton height={14} width="60%" />
          </div>
        ) : null}

        {data?.basis === "latest" ? (
          <p className="notice notice-info">
            This indexer does not serve full report history by reporter yet, so this list counts
            only the reports that are still the latest for their tier. Assets this reporter reported
            on earlier may be missing.
          </p>
        ) : null}
        {data && !data.complete ? (
          <p className="notice notice-info">
            The indexer returned more report history than this page reads, so the oldest assets may
            be missing.
          </p>
        ) : null}

        {view && view.total === 0 ? (
          <p className="notice notice-info">
            No reserve reports from this address yet. <Link href="/">See all assets</Link>.
          </p>
        ) : null}

        {view && view.total > 0 ? (
          <>
            <div
              className="table-wrap"
              ref={tableRef}
              tabIndex={-1}
              aria-label={`Assets, page ${view.page} of ${view.pageCount}`}
            >
              <table>
                <caption className="sr-only">
                  Assets this reporter has posted reserve reports on, with the asset&apos;s latest
                  coverage and this reporter&apos;s most recent report
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Asset</th>
                    <th scope="col">Coverage</th>
                    <th scope="col">Latest report</th>
                    {data?.basis === "history" ? <th scope="col">Reports</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {view.items.map((row) => (
                    <tr key={row.sac}>
                      <th scope="row">
                        <Link href={`/asset/?sac=${row.sac}`}>
                          {row.code ?? <span className="mono">{shortAddress(row.sac, 6)}</span>}
                        </Link>{" "}
                        <CopyButton value={row.sac} label="asset contract id" variant="icon" />
                        {row.code ? (
                          <div className="sub mono">{shortAddress(row.sac, 6)}</div>
                        ) : null}
                      </th>
                      <td className="num">
                        {ratioText(row.bps === null ? NOTHING_OWED_BPS : row.bps)}
                      </td>
                      <td>
                        <TierPill tier={row.latestTier} />
                        <div className="sub">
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
                        </div>
                      </td>
                      {data?.basis === "history" ? (
                        <td className="num">{row.reportCount}</td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {view.pageCount > 1 ? (
              <nav className="spread mt" aria-label="Asset list pages">
                <span className="sub" aria-live="polite">
                  {view.first}–{view.last} of {view.total}
                </span>
                <span className="row">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => goTo(view.page - 1)}
                    disabled={view.page <= 1}
                  >
                    Previous
                  </button>
                  <span className="sub">
                    Page {view.page} of {view.pageCount}
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => goTo(view.page + 1)}
                    disabled={view.page >= view.pageCount}
                  >
                    Next
                  </button>
                </span>
              </nav>
            ) : null}
          </>
        ) : null}
      </section>
      <p className="sub mt">
        <Link href="/about/">How reporters and tiers work</Link>
      </p>
    </>
  );
}

interface IssuerDelegateAsset {
  sac: string;
  code: string;
  delegate: string | null;
}

function IssuerDelegationSection({ address }: { address: string }) {
  const [assets, setAssets] = useState<IssuerDelegateAsset[] | null | undefined>(
    indexer ? undefined : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busySac, setBusySac] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    if (!indexer) {
      return () => {
        cancelled = true;
      };
    }

    void indexer
      .listAssets()
      .then(async (listed) => {
        const issued = listed.filter((asset) => asset.issuer === address);
        const contracts = await getContracts();
        const delegates = await Promise.all(
          issued.map(async (asset) => ({
            sac: asset.sac,
            code: asset.code,
            delegate: await contracts.getIssuerDelegate(asset.sac),
          })),
        );
        if (!cancelled) setAssets(delegates);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.warn("Could not load issuer delegation", err);
        setAssets([]);
        setError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
    };
  }, [address]);

  const updateDelegate = async (asset: IssuerDelegateAsset, delegate: string | null) => {
    const title = delegate ? "Set issuer delegate" : "Revoke issuer delegate";
    const toastId = startTxToast(title);
    setBusySac(asset.sac);
    try {
      const source = await connectWallet();
      if (source !== address) {
        throw new Error("Connect the issuer wallet shown on this profile to manage its delegates.");
      }
      const contracts = await getContracts();
      const prepared = await contracts.prepareSetIssuerDelegate(source, asset.sac, delegate);
      stageTxToast(toastId, "signing");
      const signed = await signXdr(prepared, source);
      stageTxToast(toastId, "submitting");
      const txHash = await contracts.submit(signed);
      setAssets((current) =>
        current?.map((row) => (row.sac === asset.sac ? { ...row, delegate } : row)),
      );
      setDrafts((current) => ({ ...current, [asset.sac]: delegate ?? "" }));
      succeedTxToast(toastId, {
        title: delegate ? "Issuer delegate set" : "Issuer delegate revoked",
        message: `${asset.code} delegation updated.`,
        txHash,
      });
    } catch (err) {
      failTxToast(toastId, {
        title: delegate ? "Could not set issuer delegate" : "Could not revoke issuer delegate",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusySac(null);
    }
  };

  if (assets === undefined && !error) {
    return (
      <section className="mt" aria-labelledby="issuer-delegation-h" aria-busy="true">
        <h2 id="issuer-delegation-h">Issuer delegation</h2>
        <Skeleton height={14} width="60%" />
      </section>
    );
  }
  if (assets === null) {
    return (
      <section className="mt" aria-labelledby="issuer-delegation-h">
        <h2 id="issuer-delegation-h">Issuer delegation</h2>
        <p className="notice notice-info">
          The asset indexer is needed to find this issuer&apos;s listed assets and their delegates.
        </p>
      </section>
    );
  }
  if (assets?.length === 0 && !error) return null;

  return (
    <section className="mt" aria-labelledby="issuer-delegation-h">
      <h2 id="issuer-delegation-h">Issuer delegation</h2>
      <p className="sub">
        Issuer delegates are set separately for each listed asset. Only the asset issuer can
        authorize a change.
      </p>
      {error ? (
        <p className="notice notice-bad" role="alert">
          Could not load issuer delegation: {error}
        </p>
      ) : null}
      {assets?.map((asset) => (
        <form
          key={asset.sac}
          className="card mt"
          onSubmit={(event) => {
            event.preventDefault();
            const value = drafts[asset.sac]?.trim() ?? "";
            if (value) void updateDelegate(asset, value);
          }}
        >
          <div className="spread" style={{ flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0 }}>{asset.code}</h3>
              <p className="sub" style={{ margin: "4px 0 0" }}>
                Current delegate:{" "}
                {asset.delegate ? <span className="mono">{asset.delegate}</span> : "None"}
              </p>
            </div>
            <label className="stack" style={{ minWidth: "min(100%, 300px)" }}>
              <span>Delegate address</span>
              <input
                type="text"
                value={drafts[asset.sac] ?? ""}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [asset.sac]: event.target.value }))
                }
                autoComplete="off"
                spellCheck={false}
                aria-label={`${asset.code} delegate address`}
              />
            </label>
          </div>
          <div className="row mt">
            <button type="submit" disabled={busySac !== null || !drafts[asset.sac]?.trim()}>
              {busySac === asset.sac ? "Updating…" : "Set delegate"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busySac !== null || asset.delegate === null}
              onClick={() => void updateDelegate(asset, null)}
            >
              Revoke
            </button>
          </div>
        </form>
      ))}
    </section>
  );
}
