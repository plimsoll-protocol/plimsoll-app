/**
 * Transaction status toasts.
 *
 * Every transaction flow runs through the same steps: prepare the call, wait
 * for the wallet signature, submit, then confirm or fail. These helpers keep
 * that story in one place so the report, list and stake pages show the same
 * wording and the same explorer link.
 */

import { explorer } from "./config";
import { toastStore, type ToastAction, type ToastPatch } from "./toast";

export type TxStage = "preparing" | "signing" | "submitting";

export const TX_STAGE_TEXT: Readonly<Record<TxStage, string>> = {
  preparing: "Preparing the transaction…",
  signing: "Waiting for your signature…",
  submitting: "Submitting to the network…",
};

export interface TxSuccess {
  title: string;
  message?: string;
  /** Transaction hash; adds a "View transaction" link. */
  txHash?: string;
}

export interface TxFailure {
  title: string;
  message: string;
}

/** Explorer link for a confirmed transaction. */
export function txAction(txHash: string): ToastAction {
  return { label: "View transaction", href: explorer.tx(txHash) };
}

/** Open a pending toast for a transaction and return the id used to update it. */
export function startTxToast(title: string): string {
  return toastStore.show({ kind: "pending", title, message: TX_STAGE_TEXT.preparing });
}

/** Move the pending toast to the next step. */
export function stageTxToast(id: string, stage: TxStage): void {
  toastStore.update(id, { kind: "pending", message: TX_STAGE_TEXT[stage] });
}

/** Replace the pending toast with a success toast. */
export function succeedTxToast(id: string, result: TxSuccess): void {
  const patch: ToastPatch = { kind: "success", title: result.title };
  if (result.message !== undefined) patch.message = result.message;
  if (result.txHash !== undefined) patch.action = txAction(result.txHash);

  if (toastStore.update(id, patch)) return;
  // The pending toast was trimmed away; show the result on its own.
  toastStore.show({
    kind: "success",
    title: result.title,
    message: result.message,
    action: result.txHash === undefined ? undefined : txAction(result.txHash),
  });
}

/** Replace the pending toast with an error toast. */
export function failTxToast(id: string, failure: TxFailure): void {
  const replaced = toastStore.update(id, {
    kind: "error",
    title: failure.title,
    message: failure.message,
  });
  if (replaced) return;
  toastStore.show({ kind: "error", title: failure.title, message: failure.message });
}
