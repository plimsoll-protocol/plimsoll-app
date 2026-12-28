"use client";

import { useState } from "react";
import { formatUnits, type IndexerStakeLock, type ReporterInfo } from "@plimsoll/sdk";
import { config, explorer } from "@/lib/config";
import { getContracts, indexer } from "@/lib/data";
import {
  formatStakeXlm,
  parseStakeXlm,
  validateReporterAddress,
  withdrawBlocker,
} from "@/lib/stake";
import { failTxToast, stageTxToast, startTxToast, succeedTxToast } from "@/lib/tx-toast";
import { connectWallet, signXdr } from "@/lib/wallet";

type View = {
  reporter: ReporterInfo | null;
  stake: bigint;
  lock: IndexerStakeLock | null;
  admin: string;
};

export default function StakePage() {
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);

  const load = async (addr: string) => {
    const invalid = validateReporterAddress(addr);
    if (invalid) throw new Error(invalid);
    const contracts = await getContracts();
    const [reporter, stake, admin, lock] = await Promise.all([
      contracts.getReporter(addr.trim()),
      contracts.stakeOf(addr.trim()),
      contracts.registryAdmin(),
      indexer ? indexer.reporterStakeLock(addr.trim()).catch(() => null) : Promise.resolve(null),
    ]);
    setView({ reporter, stake, lock, admin });
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    setHash(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const change = (kind: "deposit" | "withdraw") =>
    run(kind === "deposit" ? "Preparing deposit…" : "Preparing withdrawal…", async () => {
      const label = kind === "deposit" ? "Deposit stake" : "Withdraw stake";
      const toastId = startTxToast(label);
      try {
        if (!view) throw new Error("Load the reporter first.");
        const stroops = parseStakeXlm(amount);
        if (kind === "withdraw") {
          const blocker = withdrawBlocker(stroops, view.stake, view.lock?.locked ?? false);
          if (blocker) throw new Error(blocker);
        }
        const source = await connectWallet();
        if (source !== view.admin) {
          throw new Error(
            `Stake changes are registry-admin only. Connected wallet is not the admin (${view.admin}).`,
          );
        }
        const contracts = await getContracts();
        const xdr =
          kind === "deposit"
            ? await contracts.prepareTopUpStake(source, address.trim(), stroops)
            : await contracts.prepareReduceStake(source, address.trim(), stroops);
        stageTxToast(toastId, "signing");
        setBusy("Waiting for your signature…");
        const signed = await signXdr(xdr, source);
        stageTxToast(toastId, "submitting");
        setBusy("Submitting…");
        const hash = await contracts.submit(signed);
        succeedTxToast(toastId, {
          title: `${label} complete`,
          message: "Stake updated.",
          txHash: hash,
        });
        setHash(hash);
        await load(address);
      } catch (e) {
        failTxToast(toastId, {
          title: `${label} failed`,
          message: e instanceof Error ? e.message : String(e),
        });
        throw e;
      }
    });

  return (
    <>
      <div className="eyebrow">Reporter registry</div>
      <h1>Reporter stake</h1>
      <p className="sub" style={{ maxWidth: 680 }}>
        View a reporter&apos;s tracked stake and dispute lock period, and — with the registry admin
        wallet — deposit into or withdraw from that tracked stake on {config.networkName}. This
        records stake in the registry; it does not transfer tokens.
      </p>

      <form
        className="stack mt"
        onSubmit={(e) => {
          e.preventDefault();
          void run("Loading reporter…", () => load(address));
        }}
      >
        <label>
          Reporter account
          <input
            className="mono"
            value={address}
            onChange={(e) => setAddress(e.target.value.trim())}
            placeholder="G…"
            required
          />
        </label>
        <div className="row">
          <button type="submit" disabled={busy !== null}>
            View stake
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy !== null}
            onClick={() =>
              void run("Connecting wallet…", async () => {
                const addr = await connectWallet();
                setAddress(addr);
                await load(addr);
              })
            }
          >
            Use connected wallet
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt" style={{ maxWidth: 680 }}>
        {busy ? <p className="notice notice-info">{busy}</p> : null}
        {error ? (
          <p className="notice notice-bad" role="alert">
            {error}
          </p>
        ) : null}
        {hash ? (
          <p className="notice notice-ok">
            Stake updated.{" "}
            <a href={explorer.tx(hash)} target="_blank" rel="noreferrer">
              transaction
            </a>
          </p>
        ) : null}
      </div>

      {view ? (
        <section className="card mt" style={{ maxWidth: 680 }} aria-label="Stake details">
          {view.reporter ? (
            <p>
              <strong>{view.reporter.name}</strong> — registered reporter
            </p>
          ) : (
            <p className="notice notice-warn">This address is not a registered reporter.</p>
          )}
          <div className="stats">
            <div className="stat">
              <div className="stat-label">Current stake</div>
              <div className="stat-value">{formatStakeXlm(view.stake)}</div>
              <div className="sub">{formatUnits(view.stake, 0)} stroops</div>
            </div>
            <div className="stat">
              <div className="stat-label">Lock period</div>
              <div className="stat-value">
                {view.lock === null
                  ? "Unknown"
                  : view.lock.locked
                    ? `Locked until ledger ${view.lock.unlock_ledger ?? "—"}`
                    : "Not locked"}
              </div>
              <div className="sub">
                {view.lock === null
                  ? "Indexer lock data unavailable; not shown as unlocked."
                  : view.lock.locked
                    ? "Open disputes hold this stake."
                    : "No open dispute holds this stake."}
              </div>
            </div>
          </div>

          <form
            className="stack mt"
            onSubmit={(e) => e.preventDefault()}
            aria-label="Deposit or withdraw stake"
          >
            <label>
              Amount (XLM)
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100"
              />
              <span className="hint">Registry-admin wallet required to sign.</span>
            </label>
            <div className="row">
              <button
                type="button"
                disabled={busy !== null || !view.reporter}
                onClick={() => void change("deposit")}
              >
                Deposit stake
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy !== null || !view.reporter}
                onClick={() => void change("withdraw")}
              >
                Withdraw stake
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </>
  );
}
