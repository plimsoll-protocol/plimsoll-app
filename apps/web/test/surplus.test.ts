import { describe, it, expect } from "vitest";
import { surplusEstimate, formatSurplus } from "../lib/surplus";

describe("surplusEstimate", () => {
  it("returns null when any input is null", () => {
    expect(surplusEstimate(null, 1000n, 10_500)).toBeNull();
    expect(surplusEstimate(1050n, null, 10_500)).toBeNull();
    expect(surplusEstimate(1050n, 1000n, null)).toBeNull();
  });

  it("returns null when coverage is exactly 100%", () => {
    expect(surplusEstimate(1000n, 1000n, 10_000)).toBeNull();
  });

  it("returns null when coverage is below 100%", () => {
    expect(surplusEstimate(900n, 1000n, 9_000)).toBeNull();
  });

  it("returns null when supply is zero", () => {
    expect(surplusEstimate(1000n, 0n, 11_000)).toBeNull();
  });

  it("returns estimate when coverage exceeds 100%", () => {
    const est = surplusEstimate(1100n, 1000n, 11_000);
    expect(est).not.toBeNull();
    expect(est?.surplusAmount).toBe(100n);
    expect(est?.surplusPp).toBeCloseTo(10);
    expect(est?.coverageBps).toBe(11_000);
  });

  it("estimateForHolder proportionally allocates surplus", () => {
    const est = surplusEstimate(1100n, 1000n, 11_000)!;
    // holder has 100 out of 1000 supply = 10% → 10 surplus
    expect(est.estimateForHolder(100n)).toBe(10n);
    expect(est.estimateForHolder(0n)).toBe(0n);
    expect(est.estimateForHolder(1000n)).toBe(100n);
  });
});

describe("formatSurplus", () => {
  it("formats whole number amounts", () => {
    expect(formatSurplus(1_000_000_0n, 7)).toBe("1");
  });

  it("formats fractional amounts", () => {
    expect(formatSurplus(1_500_000_0n, 7)).toBe("1.5");
  });

  it("trims trailing zeros", () => {
    expect(formatSurplus(1_250_000_0n, 7)).toBe("1.25");
  });
});
