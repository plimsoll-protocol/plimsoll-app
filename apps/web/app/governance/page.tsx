"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import type { GovernanceProposal, GovernanceProposalStatus } from "@plimsoll/sdk";
import { Skeleton } from "@/components/ui";
import { shortAddress } from "@plimsoll/sdk";
import { indexer } from "@/lib/data";
import { explorer } from "@/lib/config";

export default function GovernancePage() {
  return (
    <Suspense fallback={<Skeleton height={40} width="60%" />}>
      <GovernanceTracker />
    </Suspense>
  );
}

function statusLabel(status: GovernanceProposalStatus): string {
  switch (status) {
    case "open":
      return "Open";
    case "passed":
      return "Passed";
    case "rejected":
      return "Rejected";
    case "executed":
      return "Executed";
    case "expired":
      return "Expired";
  }
}

function statusClass(status: GovernanceProposalStatus): string {
  switch (status) {
    case "open":
      return "pill pill-sea";
    case "passed":
    case "executed":
      return "pill pill-ok";
    case "rejected":
    case "expired":
      return "pill pill-bad";
  }
}

function votePercent(weight: string, total: bigint): string {
  if (total === 0n) return "0%";
  const pct = (BigInt(weight) * 10_000n) / total;
  return `${Number(pct) / 100}%`;
}

function GovernanceTracker() {
  const [proposals, setProposals] = useState<GovernanceProposal[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!indexer) {
      setError("Governance tracker requires the Plimsoll indexer, which is not configured.");
      return;
    }
    let cancelled = false;
    indexer
      .governanceProposals()
      .then((p) => {
        if (!cancelled) setProposals(p);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Failed to load governance proposals.");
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

  if (proposals === null) {
    return (
      <div className="mt">
        <Skeleton height={160} />
        <Skeleton height={160} />
      </div>
    );
  }

  if (proposals.length === 0) {
    return (
      <>
        <h1 className="page-title">Governance</h1>
        <div className="notice notice-info mt" role="status">
          No governance proposals on this network yet.
        </div>
      </>
    );
  }

  return (
    <div className="mt">
      <h1 className="page-title">Governance</h1>
      <p className="page-subtitle">On-chain vote status and results for all proposals.</p>
      <div className="mt">
        {proposals.map((p) => (
          <ProposalCard key={p.seq} proposal={p} />
        ))}
      </div>
    </div>
  );
}

function ProposalCard({ proposal: p }: { proposal: GovernanceProposal }) {
  const yes = BigInt(p.yes_weight);
  const no = BigInt(p.no_weight);
  const abstain = BigInt(p.abstain_weight);
  const total = yes + no + abstain;

  return (
    <article className="card mt" aria-label={`Proposal ${p.seq}: ${p.title}`}>
      <header className="card-header">
        <span className="mono small">#{p.seq}</span>
        <h2 className="card-title">{p.title}</h2>
        <span className={statusClass(p.status)} aria-label={`Status: ${statusLabel(p.status)}`}>
          {statusLabel(p.status)}
        </span>
      </header>

      {p.description && <p className="card-body">{p.description}</p>}

      <dl className="stat-row mt">
        <div>
          <dt>Proposer</dt>
          <dd>
            {explorer ? (
              <Link
                href={`${explorer}/account/${p.proposer}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {shortAddress(p.proposer)}
              </Link>
            ) : (
              <span className="mono small">{shortAddress(p.proposer)}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Vote ledgers</dt>
          <dd>
            {p.vote_start_ledger.toLocaleString()}–{p.vote_end_ledger.toLocaleString()}
          </dd>
        </div>
      </dl>

      <div className="vote-bars mt" role="group" aria-label="Vote breakdown">
        <VoteBar
          label="Yes"
          weight={p.yes_weight}
          percent={votePercent(p.yes_weight, total)}
          colorVar="--ok"
        />
        <VoteBar
          label="No"
          weight={p.no_weight}
          percent={votePercent(p.no_weight, total)}
          colorVar="--bad"
        />
        <VoteBar
          label="Abstain"
          weight={p.abstain_weight}
          percent={votePercent(p.abstain_weight, total)}
          colorVar="--ink-3"
        />
      </div>

      {p.votes.length > 0 && (
        <details className="mt">
          <summary>
            {p.votes.length} vote{p.votes.length !== 1 ? "s" : ""}
          </summary>
          <ul className="vote-list">
            {p.votes.map((v, i) => (
              <li key={i} className="vote-row">
                <span className="mono small">{shortAddress(v.voter)}</span>
                <span className="vote-choice">{v.choice}</span>
                <span className="vote-weight">{v.weight}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function VoteBar({
  label,
  weight,
  percent,
  colorVar,
}: {
  label: string;
  weight: string;
  percent: string;
  colorVar: string;
}) {
  return (
    <div className="vote-bar-row">
      <span className="vote-bar-label">{label}</span>
      <div className="vote-bar-track" role="meter" aria-label={`${label}: ${percent}`}>
        <div
          className="vote-bar-fill"
          style={{ width: percent, backgroundColor: `var(${colorVar})` }}
        />
      </div>
      <span className="vote-bar-pct">{percent}</span>
      <span className="vote-bar-weight mono small">{weight}</span>
    </div>
  );
}
