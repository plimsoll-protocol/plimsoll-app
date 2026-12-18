"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { bpsToPercent } from "@plimsoll/sdk";
import type { IndexerAssetGroup } from "@plimsoll/sdk";
import { Gauge, Skeleton, StatusPill, nowSecs, statusOf } from "@/components/ui";
import { indexer } from "@/lib/data";

export default function GroupPage() {
  return (
    <Suspense fallback={<Skeleton height={40} width="60%" />}>
      <GroupDashboard />
    </Suspense>
  );
}

function GroupDashboard() {
  const [groups, setGroups] = useState<IndexerAssetGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!indexer) {
      setError("Asset group dashboard requires the Plimsoll indexer, which is not configured.");
      return;
    }
    let cancelled = false;
    indexer
      .assetGroups()
      .then((g) => {
        if (!cancelled) setGroups(g);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Failed to load asset groups.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="notice notice-warn mt" role="alert">
        {error}
      </div>
    );
  }

  if (groups === null) {
    return (
      <div className="mt">
        <Skeleton height={120} />
        <Skeleton height={120} />
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="notice notice-info mt" role="status">
        No asset groups are defined on this network.
      </div>
    );
  }

  return (
    <div className="mt">
      <h1 className="page-title">Asset Group Dashboard</h1>
      <p className="page-subtitle">
        Bundled asset groups — combined coverage shown as a single card.
      </p>
      <div className="card-grid mt">
        {groups.map((group) => (
          <GroupCard key={group.id} group={group} />
        ))}
      </div>
    </div>
  );
}

function GroupCard({ group }: { group: IndexerAssetGroup }) {
  const bps = group.aggregate_bps ?? undefined;
  const status = statusOf(bps, undefined, undefined, nowSecs());

  return (
    <article className="asset-card" aria-label={group.name}>
      <header className="asset-card-header">
        <span className="asset-code">{group.name}</span>
        <StatusPill status={status} />
      </header>

      <div className="asset-card-gauge">
        <Gauge bps={bps} status={status} />
        <span className="asset-card-ratio" aria-label="Coverage ratio">
          {bps !== undefined ? (bpsToPercent(bps) ?? "—") : "—"}
        </span>
      </div>

      <dl className="asset-card-stats">
        <div>
          <dt>Assets</dt>
          <dd>{group.sacs.length}</dd>
        </div>
        {group.aggregate_tier && (
          <div>
            <dt>Min tier</dt>
            <dd>{group.aggregate_tier.replace("_", " ")}</dd>
          </div>
        )}
      </dl>

      <ul className="group-sac-list" aria-label="Assets in group">
        {group.sacs.map((sac) => (
          <li key={sac}>
            <Link href={`/asset?sac=${encodeURIComponent(sac)}`} className="mono small">
              {sac.slice(0, 8)}…{sac.slice(-4)}
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
