const FULL_COVERAGE_BPS = 10_000;

export interface SurplusEstimate {
  reserves: bigint;
  supply: bigint;
  surplusAmount: bigint;
  coverageBps: number;
  /** Percentage points above 100% coverage. */
  surplusPp: number;
  /** Estimate the surplus payout for a holder of `holdAmount` units. */
  estimateForHolder: (holdAmount: bigint) => bigint;
}

/**
 * Returns a surplus estimate when coverage exceeds 100% (10 000 BPS).
 * Returns null if coverage is at or below 100%, or if any input is missing.
 */
export function surplusEstimate(
  reserves: bigint | undefined | null,
  supply: bigint | undefined | null,
  coverageBps: number | undefined | null,
): SurplusEstimate | null {
  if (reserves == null || supply == null || coverageBps == null) return null;
  if (coverageBps <= FULL_COVERAGE_BPS) return null;
  if (supply === 0n) return null;

  const surplusAmount = reserves - supply;
  const surplusPp = (coverageBps - FULL_COVERAGE_BPS) / 100;

  return {
    reserves,
    supply,
    surplusAmount,
    coverageBps,
    surplusPp,
    estimateForHolder(holdAmount: bigint): bigint {
      if (supply === 0n) return 0n;
      return (surplusAmount * holdAmount) / supply;
    },
  };
}

/** Format a bigint amount with the given decimal places, trimming trailing zeros. */
export function formatSurplus(amount: bigint, decimals: number): string {
  const factor = 10 ** decimals;
  const whole = amount / BigInt(factor);
  const frac = amount % BigInt(factor);
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return fracStr ? `${whole}.${fracStr}` : String(whole);
}
