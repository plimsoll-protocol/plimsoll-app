import { StrKey } from "@stellar/stellar-sdk";
import { formatUnits, parseUnits } from "@plimsoll/sdk";

/** Parse an XLM amount into stroops; throws with a form-ready message. */
export function parseStakeXlm(value: string): bigint {
  const stroops = parseUnits(value.trim());
  if (stroops <= 0n) throw new Error("Enter an amount above zero.");
  return stroops;
}

export function formatStakeXlm(stroops: bigint): string {
  return `${formatUnits(stroops, 7, 7)} XLM`;
}

export function validateReporterAddress(address: string): string | null {
  return StrKey.isValidEd25519PublicKey(address.trim())
    ? null
    : "Reporter must be a valid Stellar account address (starts with G).";
}

/** Withdrawal is blocked while disputes lock the stake or amount exceeds it. */
export function withdrawBlocker(
  amountStroops: bigint,
  stakeStroops: bigint,
  locked: boolean,
): string | null {
  if (locked)
    return "Stake is locked by an open dispute; withdrawal is unavailable until it unlocks.";
  if (amountStroops > stakeStroops) return "Amount exceeds the reporter's current stake.";
  return null;
}
