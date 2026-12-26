import { describe, expect, it } from "vitest";
import {
  formatStakeXlm,
  parseStakeXlm,
  validateReporterAddress,
  withdrawBlocker,
} from "../lib/stake";

describe("stake helpers", () => {
  it("parses XLM to stroops exactly", () => {
    expect(parseStakeXlm("1.5")).toBe(15_000_000n);
    expect(parseStakeXlm("0.0000001")).toBe(1n);
    expect(() => parseStakeXlm("0")).toThrow(/above zero/);
    expect(() => parseStakeXlm("-1")).toThrow();
  });
  it("formats stroops", () => {
    expect(formatStakeXlm(15_000_000n)).toBe("1.5 XLM");
    expect(formatStakeXlm(0n)).toBe("0 XLM");
  });
  it("validates reporter address", () => {
    expect(
      validateReporterAddress("GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"),
    ).toBeNull();
    expect(validateReporterAddress("nope")).toMatch(/valid Stellar/);
  });
  it("blocks locked or excessive withdrawals", () => {
    expect(withdrawBlocker(1n, 10n, true)).toMatch(/locked/);
    expect(withdrawBlocker(11n, 10n, false)).toMatch(/exceeds/);
    expect(withdrawBlocker(10n, 10n, false)).toBeNull();
  });
});
