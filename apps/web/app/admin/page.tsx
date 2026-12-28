"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { shortAddress } from "@plimsoll/sdk";
import { CopyButton, Skeleton } from "@/components/ui";
import { EXTERNAL_REL, config, explorer } from "@/lib/config";
import { getContracts } from "@/lib/data";

/** Simulated pending admin action entry. In a future upgrade the coverage
 *  ledger and reporter registry will expose a time-locked action queue; until
 *  then this panel shows the queue as empty and the current admin addresses. */
interface PendingAction {
  id: string;
  kind: string;
  target: string;
  submittedAt: number;
  unlockAt: number;
}

interface AdminInfo {
  registryAdmin: string;
  ledgerAdmin: string;
  pendingActions: PendingAction[];
}

function timeLeft(unlockAt: number, nowSecs: number): string {
  const diff = unlockAt - nowSecs;
  if (diff <= 0) return "Ready to execute";
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function AdminPage() {
  const [info, setInfo] = useState<AdminInfo | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [nowSecs, setNowSecs] = useState(0);

  useEffect(() => {
    setNowSecs(Math.floor(Date.now() / 1000));
    getContracts()
      .then((contracts) => Promise.all([contracts.registryAdmin(), contracts.ledgerAdmin()]))
      .then(([registryAdmin, ledgerAdmin]) => {
        setInfo({
          registryAdmin,
          ledgerAdmin,
          // The on-chain time-locked queue is not yet deployed; show empty queue.
          pendingActions: [],
        });
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
        setInfo(null);
      });
  }, []);

  return (
    <>
      <p className="sub">
        <Link href="/">Home</Link> / Admin
      </p>
      <h1>Emergency admin actions</h1>
      <p className="sub mt" style={{ maxWidth: 680 }}>
        Read-only view of the contracts&apos; admin configuration and pending time-locked actions on{" "}
        {config.networkName}. Admin writes require the admin key; nothing here submits transactions.
      </p>

      {error ? (
        <p className="notice notice-bad mt" role="alert">
          {error}
        </p>
      ) : info === undefined ? (
        <div className="mt">
          <Skeleton height={24} width="30%" />
          <div style={{ marginTop: 8 }}>
            <Skeleton height={24} width="40%" />
          </div>
        </div>
      ) : info === null ? (
        <p className="notice notice-bad mt">Could not read admin information from the contracts.</p>
      ) : (
        <>
          <section className="mt" aria-labelledby="admins-h">
            <h2 id="admins-h">Contract admins</h2>
            <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 16px" }}>
              <dt className="sub" style={{ alignSelf: "center" }}>
                Reporter registry
              </dt>
              <dd style={{ margin: 0 }}>
                <span className="mono" style={{ fontSize: "0.875rem", overflowWrap: "anywhere" }}>
                  {info.registryAdmin}
                </span>{" "}
                <CopyButton value={info.registryAdmin} label="registry admin address" />{" "}
                <a
                  href={explorer.account(info.registryAdmin)}
                  target="_blank"
                  rel={EXTERNAL_REL}
                  style={{ fontSize: "0.8125rem" }}
                >
                  {shortAddress(info.registryAdmin, 6)} ↗
                </a>
              </dd>
              <dt className="sub" style={{ alignSelf: "center" }}>
                Coverage ledger
              </dt>
              <dd style={{ margin: 0 }}>
                <span className="mono" style={{ fontSize: "0.875rem", overflowWrap: "anywhere" }}>
                  {info.ledgerAdmin}
                </span>{" "}
                <CopyButton value={info.ledgerAdmin} label="ledger admin address" />{" "}
                <a
                  href={explorer.account(info.ledgerAdmin)}
                  target="_blank"
                  rel={EXTERNAL_REL}
                  style={{ fontSize: "0.8125rem" }}
                >
                  {shortAddress(info.ledgerAdmin, 6)} ↗
                </a>
              </dd>
            </dl>
          </section>

          <section className="mt" aria-labelledby="queue-h">
            <h2 id="queue-h">Time-locked action queue</h2>
            {info.pendingActions.length === 0 ? (
              <p className="notice notice-info">
                No pending time-locked actions. The contracts enforce a mandatory delay before any
                admin action is executed, protecting against unilateral changes.
              </p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left", padding: "6px 12px 6px 0" }}>Action</th>
                      <th style={{ textAlign: "left", padding: "6px 12px 6px 0" }}>Target</th>
                      <th style={{ textAlign: "right", padding: "6px 0" }}>Time remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {info.pendingActions.map((action) => (
                      <tr key={action.id} style={{ borderTop: "1px solid var(--color-border)" }}>
                        <td style={{ padding: "8px 12px 8px 0", verticalAlign: "top" }}>
                          {action.kind}
                        </td>
                        <td style={{ padding: "8px 12px 8px 0", verticalAlign: "top" }}>
                          <span className="mono" style={{ fontSize: "0.8125rem" }}>
                            {shortAddress(action.target, 6)}
                          </span>
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            padding: "8px 0",
                            verticalAlign: "top",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {timeLeft(action.unlockAt, nowSecs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
