import { describe, expect, it } from "vitest";
import { registrationState, registrationSteps } from "../lib/asset-registration";

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

describe("asset registration state", () => {
  it("incomplete until both fields are present", () => {
    expect(registrationState("", ISSUER, null, null).kind).toBe("incomplete");
    expect(registrationState("USDC", "", null, null).kind).toBe("incomplete");
  });
  it("rejects bad codes and issuers", () => {
    expect(registrationState("bad code!", ISSUER, null, null).kind).toBe("invalid");
    expect(registrationState("USDC", "not-an-address", null, null).kind).toBe("invalid");
  });
  it("ready, already-listed and needs-sac", () => {
    expect(registrationState("USDC", ISSUER, false, true).kind).toBe("ready");
    expect(registrationState("USDC", ISSUER, true, true).kind).toBe("already-listed");
    expect(registrationState("USDC", ISSUER, false, false).kind).toBe("needs-sac");
  });
  it("steps mention indexer supply posting", () => {
    const steps = registrationSteps(registrationState("USDC", ISSUER, false, true));
    expect(steps.join(" ")).toContain("indexer");
  });
});
