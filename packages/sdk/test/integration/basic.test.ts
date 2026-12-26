/**
 * Basic SDK integration tests against a local Quickstart node.
 *
 * These tests are skipped automatically when the Quickstart node is not
 * running.  To run them:
 *
 *   docker run --rm -d -p 8000:8000 stellar/quickstart --testnet
 *   # deploy plimsoll-contracts and start plimsoll-indexer
 *   PLIMSOLL_QUICKSTART_COVERAGE_LEDGER_ID=C... \
 *   PLIMSOLL_QUICKSTART_REGISTRY_ID=C...       \
 *   npm run test:integration -w @plimsoll/sdk
 */

import { describe, expect, it } from "vitest";
import { quickstartOrSkip } from "./quickstart";

describe("Quickstart integration — indexer", () => {
  it("health endpoint returns ok or lagging", async (ctx) => {
    const { indexer } = await quickstartOrSkip(ctx);
    const health = await indexer.health();
    expect(["ok", "lagging"]).toContain(health.status);
  });

  it("network() returns coverage ledger id", async (ctx) => {
    const { indexer } = await quickstartOrSkip(ctx);
    const net = await indexer.network();
    expect(net.coverage_ledger_id).toBeTruthy();
    expect(net.network_passphrase).toBeTruthy();
  });

  it("listAssets() returns an array", async (ctx) => {
    const { indexer } = await quickstartOrSkip(ctx);
    const assets = await indexer.listAssets();
    expect(Array.isArray(assets)).toBe(true);
  });

  it("reporters() returns an array", async (ctx) => {
    const { indexer } = await quickstartOrSkip(ctx);
    const reporters = await indexer.reporters();
    expect(Array.isArray(reporters)).toBe(true);
  });

  it("assetGroups() returns an array (or empty when not supported)", async (ctx) => {
    const { indexer } = await quickstartOrSkip(ctx);
    const groups = await indexer.assetGroups();
    expect(Array.isArray(groups)).toBe(true);
  });

  it("governanceProposals() returns an array (or empty when not supported)", async (ctx) => {
    const { indexer } = await quickstartOrSkip(ctx);
    const proposals = await indexer.governanceProposals();
    expect(Array.isArray(proposals)).toBe(true);
  });
});

describe("Quickstart integration — contracts", () => {
  it("listAssets() returns an array from the coverage ledger", async (ctx) => {
    const { contracts } = await quickstartOrSkip(ctx);
    if (!contracts) {
      ctx.skip("contracts not available without PLIMSOLL_QUICKSTART_COVERAGE_LEDGER_ID");
    }
    // contracts is narrowed to non-null by the skip above.
    const assets = await contracts!.listAssets();
    expect(Array.isArray(assets)).toBe(true);
  });
});
