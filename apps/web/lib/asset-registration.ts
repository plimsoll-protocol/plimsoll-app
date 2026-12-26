import { validateAsset, type AssetRef } from "./watch";

/** Where an asset sits in the registration-for-indexing flow. */
export type RegistrationState =
  | { kind: "incomplete" }
  | { kind: "invalid"; error: string }
  | { kind: "ready"; asset: AssetRef }
  | { kind: "already-listed"; asset: AssetRef }
  | { kind: "needs-sac"; asset: AssetRef };

export function registrationState(
  code: string,
  issuer: string,
  listed: boolean | null,
  sacExists: boolean | null,
): RegistrationState {
  if (!code.trim() || !issuer.trim()) return { kind: "incomplete" };
  const v = validateAsset(code, issuer);
  if (!v.ok) return { kind: "invalid", error: v.error };
  if (listed) return { kind: "already-listed", asset: v.asset };
  if (sacExists === false) return { kind: "needs-sac", asset: v.asset };
  return { kind: "ready", asset: v.asset };
}

/** Plain-language next steps shown before and after submitting. */
export function registrationSteps(state: RegistrationState): string[] {
  switch (state.kind) {
    case "already-listed":
      return [
        "This asset is already on the coverage ledger.",
        "The indexer picks up listed assets automatically; no further submission is needed.",
        "Reserve reports can be posted from the report page.",
      ];
    case "needs-sac":
      return [
        "Deploy the asset's Stellar Asset Contract (one-time, permissionless).",
        "List the asset on the coverage ledger in the same flow.",
        "The indexer then starts posting supply for coverage indexing.",
      ];
    case "ready":
      return [
        "Sign the listing transaction with your wallet.",
        "Once it lands, the indexer starts posting supply for coverage indexing.",
        "Post a reserve report so coverage can be computed.",
      ];
    default:
      return [
        "Enter the asset code and issuer account.",
        "We derive the Stellar Asset Contract address and check whether it is already listed.",
      ];
  }
}
