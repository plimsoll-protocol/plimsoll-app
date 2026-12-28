"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { Role } from "@plimsoll/sdk";
import { explorer } from "@/lib/config";
import { getContracts } from "@/lib/data";
import {
  REPORTER_CONFIRMATION_WINDOW_SECONDS,
  confirmationSecondsRemaining,
  formatConfirmationCountdown,
} from "@/lib/reporter-activation";
import { connectWallet, signXdr, WalletError } from "@/lib/wallet";

type ActivationStatus =
  | { kind: "idle" }
  | { kind: "busy"; message: string }
  | { kind: "error"; message: string }
  | { kind: "registered"; hash: string }
  | { kind: "confirmed" }
  | { kind: "expired" };

const ROLE_OPTIONS = [
  { value: Role.Auditor, label: "Auditor" },
  { value: Role.Transcriber, label: "Transcriber" },
  { value: Role.SupplyPoster, label: "Supply poster" },
] as const;

export default function ReporterRegistrationPage() {
  const [reporterAddress, setReporterAddress] = useState("");
  const [role, setRole] = useState<number>(Role.Auditor);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<ActivationStatus>({ kind: "idle" });
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [step, setStep] = useState<1 | 2>(1);

  const reporterValid = StrKey.isValidEd25519PublicKey(reporterAddress.trim());
  const nameValid = name.trim().length >= 2 && name.trim().length <= 64;

  useEffect(() => {
    if (deadline === null) return;
    const update = () => {
      const seconds = confirmationSecondsRemaining(deadline);
      setRemaining(seconds);
      if (seconds === 0) setStatus({ kind: "expired" });
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  async function registerReporter(event: FormEvent) {
    event.preventDefault();
    if (!reporterValid || !nameValid || status.kind === "busy") return;

    try {
      setStatus({ kind: "busy", message: "Checking registry administrator…" });
      const admin = await connectWallet();
      const contracts = await getContracts();
      const registryAdmin = await contracts.registryAdmin();
      if (admin !== registryAdmin) {
        throw new Error("The connected wallet is not the reporter registry administrator.");
      }

      setStatus({ kind: "busy", message: "Preparing reporter registration…" });
      const xdr = await contracts.prepareSetReporter(
        admin,
        reporterAddress.trim(),
        role as Role,
        name.trim(),
      );
      setStatus({ kind: "busy", message: "Waiting for your signature…" });
      const signed = await signXdr(xdr, admin);
      setStatus({ kind: "busy", message: "Submitting registration…" });
      const hash = await contracts.submit(signed);
      const nextDeadline = Date.now() + REPORTER_CONFIRMATION_WINDOW_SECONDS * 1000;
      setDeadline(nextDeadline);
      setRemaining(REPORTER_CONFIRMATION_WINDOW_SECONDS);
      setStatus({ kind: "registered", hash });
      setStep(2);
    } catch (error) {
      const message =
        error instanceof WalletError || error instanceof Error
          ? error.message
          : "Could not register the reporter.";
      setStatus({ kind: "error", message });
    }
  }

  async function confirmActivation() {
    if (status.kind === "busy" || deadline === null) return;
    if (confirmationSecondsRemaining(deadline) === 0) {
      setStatus({ kind: "expired" });
      return;
    }

    try {
      setStatus({ kind: "busy", message: "Waiting for reporter wallet connection…" });
      const address = await connectWallet();
      if (address !== reporterAddress.trim()) {
        throw new Error(
          "The connected wallet does not match the reporter address selected during registration.",
        );
      }

      setStatus({ kind: "busy", message: "Checking reporter activation…" });
      const reporter = await (await getContracts()).getReporter(address);
      if (!reporter) {
        throw new Error("The reporter is not active in the registry yet.");
      }
      if (reporter.role !== role || reporter.name !== name.trim()) {
        throw new Error("The active reporter details do not match this registration.");
      }
      setStatus({ kind: "confirmed" });
    } catch (error) {
      const message =
        error instanceof WalletError || error instanceof Error
          ? error.message
          : "Could not confirm reporter activation.";
      setStatus({ kind: "error", message });
    }
  }

  function restart() {
    setDeadline(null);
    setRemaining(0);
    setStatus({ kind: "idle" });
    setStep(1);
  }

  return (
    <>
      <div className="eyebrow">Reporter registry</div>
      <h1>Activate a reporter</h1>
      <p className="sub" style={{ maxWidth: 680 }}>
        Registry administrators register a reporter, then the reporter confirms the wallet and
        activation details within the confirmation window.
      </p>

      <ol className="steps mt" aria-label="Reporter activation progress">
        <li
          className={step === 1 ? "step-active" : undefined}
          aria-current={step === 1 ? "step" : undefined}
        >
          <strong>Register</strong>
          <div className="sub">Set the address, role and name.</div>
        </li>
        <li
          className={step === 2 ? "step-active" : undefined}
          aria-current={step === 2 ? "step" : undefined}
        >
          <strong>Confirm</strong>
          <div className="sub">The reporter verifies the activation.</div>
        </li>
      </ol>

      {step === 1 ? (
        <form
          className="stack card mt"
          onSubmit={(event) => void registerReporter(event)}
          noValidate
        >
          <label htmlFor="reporter-address">
            Reporter wallet address
            <input
              id="reporter-address"
              value={reporterAddress}
              onChange={(event) => setReporterAddress(event.target.value)}
              placeholder="G..."
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={reporterAddress.length > 0 && !reporterValid}
            />
            {reporterAddress && !reporterValid ? (
              <span className="field-error" role="alert">
                Enter a valid Stellar public key.
              </span>
            ) : null}
          </label>

          <label htmlFor="reporter-role">
            Role
            <select
              id="reporter-role"
              value={role}
              onChange={(event) => setRole(Number(event.target.value))}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor="reporter-name">
            Public name
            <input
              id="reporter-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Acme Audit LLP"
              aria-invalid={name.length > 0 && !nameValid}
            />
            {name && !nameValid ? (
              <span className="field-error" role="alert">
                Enter a name between 2 and 64 characters.
              </span>
            ) : null}
          </label>

          <button type="submit" disabled={!reporterValid || !nameValid || status.kind === "busy"}>
            {status.kind === "busy" ? "Registering…" : "Register reporter"}
          </button>
        </form>
      ) : (
        <section className="card mt" aria-labelledby="confirm-heading">
          <h2 id="confirm-heading">Confirm reporter activation</h2>
          {status.kind !== "expired" && status.kind !== "confirmed" ? (
            <p className="sub" role="timer" aria-live="polite">
              Confirmation deadline: <strong>{formatConfirmationCountdown(remaining)}</strong>
            </p>
          ) : null}

          <p className="sub">
            Reporter: <code className="break">{reporterAddress.trim()}</code>
            <br />
            Role: {ROLE_OPTIONS.find((option) => option.value === role)?.label}
            <br />
            Name: {name.trim()}
          </p>

          {status.kind === "registered" ? (
            <p className="notice notice-ok">
              Registration submitted.{" "}
              <a href={explorer.tx(status.hash)} target="_blank" rel="noreferrer">
                View transaction
              </a>
            </p>
          ) : null}

          {status.kind === "confirmed" ? (
            <p className="notice notice-ok" role="status">
              Reporter activation confirmed. <Link href="/reporters/">View the registry</Link>
            </p>
          ) : null}

          {status.kind === "expired" ? (
            <div className="notice notice-warn" role="alert">
              <strong>The confirmation window has expired.</strong>
              <p>Restart registration to set a new confirmation deadline.</p>
              <button type="button" onClick={restart}>
                Restart registration
              </button>
            </div>
          ) : null}

          {status.kind !== "confirmed" && status.kind !== "expired" ? (
            <button
              type="button"
              onClick={() => void confirmActivation()}
              disabled={status.kind === "busy"}
            >
              Connect reporter wallet and confirm
            </button>
          ) : null}
        </section>
      )}

      {status.kind === "error" ? (
        <p className="notice notice-bad mt" role="alert">
          {status.message}
        </p>
      ) : null}
      {status.kind === "busy" ? (
        <p className="notice notice-info mt" role="status">
          {status.message}
        </p>
      ) : null}
    </>
  );
}
