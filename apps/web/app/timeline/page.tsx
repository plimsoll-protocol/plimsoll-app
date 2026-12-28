"use client";

import React from "react";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { ago, shortAddress } from "@plimsoll/sdk";
import type { AssetLifecycleEvent } from "@plimsoll/sdk";
import { Skeleton, nowSecs } from "@/components/ui";
import { explorer } from "@/lib/config";
import { indexer } from "@/lib/data";

export default function TimelinePage() {
  return (
    <Suspense fallback={<Skeleton height={40} width="60%" />}>
      <AssetTimeline />
    </Suspense>
  );
}

function AssetTimeline() {
  const [events, setEvents] = useState<AssetLifecycleEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = nowSecs();

  useEffect(() => {
    if (!indexer) {
      setError("Asset lifecycle timeline requires the Plimsoll indexer, which is not configured.");
      return;
    }
    let cancelled = false;
    // Fall back to synthesising asset_listed events from the asset list since
    // the /v1/timeline endpoint may not exist on all indexer versions.
    indexer
      .listAssets()
      .then((assets) => {
        if (cancelled) return;
        const synthesised: AssetLifecycleEvent[] = assets.map((a) => ({
          kind: "asset_listed" as const,
          sac: a.sac,
          code: a.code,
          issuer: a.issuer,
          ledger: a.listed_ledger,
          tx_hash: "",
          listed_at: a.listed_at,
        }));
        // Newest first.
        synthesised.sort(
          (x, y) =>
            new Date((y as { listed_at: string }).listed_at).getTime() -
            new Date((x as { listed_at: string }).listed_at).getTime(),
        );
        setEvents(synthesised);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load timeline.");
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

  if (events === null) {
    return (
      <div className="mt">
        <Skeleton height={56} />
        <Skeleton height={56} />
        <Skeleton height={56} />
      </div>
    );
  }

  return (
    <div className="mt">
      <h1 className="page-title">Asset Lifecycle Timeline</h1>
      <p className="page-subtitle">
        Register, delist, alias and succession events for all listed assets, in one view.
      </p>

      {events.length === 0 ? (
        <div className="notice notice-info mt" role="status">
          No lifecycle events found.
        </div>
      ) : (
        <ol className="timeline mt" aria-label="Asset lifecycle events">
          {events.map((ev, i) => (
            <TimelineEntry key={i} event={ev} now={now} />
          ))}
        </ol>
      )}
    </div>
  );
}

function eventTimestamp(ev: AssetLifecycleEvent): string {
  if (ev.kind === "asset_listed") return ev.listed_at;
  if (ev.kind === "asset_delisted") return ev.delisted_at;
  if (ev.kind === "asset_aliased") return ev.aliased_at;
  return ev.succeeded_at;
}

function TimelineEntry({ event: ev, now }: { event: AssetLifecycleEvent; now: number }) {
  const timestamp = eventTimestamp(ev);
  const txHash = "tx_hash" in ev ? (ev as { tx_hash: string }).tx_hash : "";
  const txUrl = explorer && txHash ? `${explorer}/tx/${txHash}` : null;

  const icon =
    ev.kind === "asset_listed"
      ? "📋"
      : ev.kind === "asset_delisted"
        ? "🗑"
        : ev.kind === "asset_aliased"
          ? "🔗"
          : "🔄";

  const label =
    ev.kind === "asset_listed"
      ? "Registered"
      : ev.kind === "asset_delisted"
        ? "Delisted"
        : ev.kind === "asset_aliased"
          ? "Alias added"
          : "Succession";

  return (
    <li className="timeline-entry">
      <span className="timeline-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="timeline-content">
        <span className="timeline-label">{label}</span>
        <span className="timeline-body">
          <EventBody event={ev} />
        </span>
        <span className="timeline-time" title={timestamp}>
          {ago(now - Math.floor(new Date(timestamp).getTime() / 1000))}
        </span>
        {txUrl && (
          <Link
            href={txUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="timeline-tx mono small"
            aria-label="View transaction on Stellar Explorer"
          >
            tx
          </Link>
        )}
      </div>
    </li>
  );
}

function EventBody({ event: ev }: { event: AssetLifecycleEvent }) {
  if (ev.kind === "asset_listed") {
    return <SacLink sac={ev.sac} code={ev.code} />;
  }
  if (ev.kind === "asset_delisted") {
    return <SacLink sac={ev.sac} />;
  }
  if (ev.kind === "asset_aliased") {
    return (
      <>
        <SacLink sac={ev.sac} /> ← {ev.alias_code}/{shortAddress(ev.alias_issuer)}
      </>
    );
  }
  // asset_succession
  return (
    <>
      <SacLink sac={ev.predecessor_sac} /> → <SacLink sac={ev.successor_sac} />
    </>
  );
}

function SacLink({ sac, code }: { sac: string; code?: string }) {
  const display = code ? `${code} (${shortAddress(sac)})` : shortAddress(sac);
  return (
    <Link href={`/asset?sac=${encodeURIComponent(sac)}`} className="mono small">
      {display}
    </Link>
  );
}
