import { describe, it, expect } from "vitest";
import { Tier } from "@plimsoll/sdk";
import { TIER_WEIGHTS, credibilityBreakdown } from "../lib/credibility";
import type { ReportView } from "../lib/data";

const makeReport = (tier: Tier, amount: bigint): ReportView => ({
  tier,
  amount,
  asOf: 0,
  postedAt: 0,
  reporter: "GREPORTER",
  docHash: "a".repeat(64),
  docUri: "ipfs://test",
  origin: "chain",
});

describe("TIER_WEIGHTS", () => {
  it("assigns correct weights", () => {
    expect(TIER_WEIGHTS[Tier.Transcribed]).toBe(1);
    expect(TIER_WEIGHTS[Tier.IssuerSigned]).toBe(2);
    expect(TIER_WEIGHTS[Tier.AuditorSigned]).toBe(4);
  });
});

describe("credibilityBreakdown", () => {
  it("returns null scores when supply is missing", () => {
    const reports = { [Tier.Transcribed]: makeReport(Tier.Transcribed, 1000n) };
    const result = credibilityBreakdown(reports, null);
    expect(result.weightedScore).toBeNull();
    expect(result.rows.every((r) => r.score === null)).toBe(true);
  });

  it("returns null scores when supply is zero", () => {
    const reports = { [Tier.Transcribed]: makeReport(Tier.Transcribed, 1000n) };
    const result = credibilityBreakdown(reports, 0n);
    expect(result.weightedScore).toBeNull();
  });

  it("computes correct weighted score with one tier", () => {
    const reports = { [Tier.Transcribed]: makeReport(Tier.Transcribed, 10_000n) };
    const result = credibilityBreakdown(reports, 10_000n);
    // coverageFraction = 1.0, weight = 1, weighted score = 1.0/1 = 1.0
    expect(result.weightedScore).toBeCloseTo(1.0);
    const row = result.rows.find((r) => r.tier === Tier.Transcribed);
    expect(row?.coverageFraction).toBeCloseTo(1.0);
    expect(row?.score).toBeCloseTo(1.0);
  });

  it("computes weighted score with multiple tiers", () => {
    const reports = {
      [Tier.Transcribed]: makeReport(Tier.Transcribed, 5_000n),
      [Tier.AuditorSigned]: makeReport(Tier.AuditorSigned, 10_000n),
    };
    const result = credibilityBreakdown(reports, 10_000n);
    // Transcribed: frac=0.5, weight=1, score=0.5
    // AuditorSigned: frac=1.0, weight=4, score=4.0
    // totalWeight = 5, weightedScore = (0.5 + 4.0) / 5 = 0.9
    expect(result.totalWeight).toBe(5);
    expect(result.weightedScore).toBeCloseTo(0.9);
  });
});
