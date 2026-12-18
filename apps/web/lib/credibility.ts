import { Tier, tierLabel } from "@plimsoll/sdk";
import type { ReportView } from "./data";

export const TIER_WEIGHTS: Record<Tier, number> = {
  [Tier.Transcribed]: 1,
  [Tier.IssuerSigned]: 2,
  [Tier.AuditorSigned]: 4,
};

export interface CredibilityRow {
  tier: Tier;
  label: string;
  weight: number;
  coverageFraction: number | null;
  score: number | null;
}

export interface CredibilityBreakdown {
  rows: CredibilityRow[];
  totalWeight: number;
  weightedScore: number | null;
}

/**
 * Compute a credibility breakdown for an asset given its reports and total supply.
 * Each tier's score = (reserves / supply) * weight, summed and normalized.
 */
export function credibilityBreakdown(
  reports: Partial<Record<Tier, ReportView>>,
  supply: bigint | null | undefined,
): CredibilityBreakdown {
  const tiers: Tier[] = [Tier.Transcribed, Tier.IssuerSigned, Tier.AuditorSigned];
  let totalWeight = 0;
  let weightedSum: number | null = null;

  const rows: CredibilityRow[] = tiers.map((tier) => {
    const report = reports[tier];
    const weight = TIER_WEIGHTS[tier];
    let coverageFraction: number | null = null;
    let score: number | null = null;

    if (report && supply != null && supply > 0n) {
      coverageFraction = Number(report.amount) / Number(supply);
      score = coverageFraction * weight;
      totalWeight += weight;
      weightedSum = (weightedSum ?? 0) + score;
    }

    return { tier, label: tierLabel(tier), weight, coverageFraction, score };
  });

  const weightedScore = totalWeight > 0 && weightedSum != null ? weightedSum / totalWeight : null;

  return { rows, totalWeight, weightedScore };
}
