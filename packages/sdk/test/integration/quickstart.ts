/**
 * Harness for SDK integration tests that run against a local Quickstart node.
 *
 * Usage:
 *   docker run --rm -d -p 8000:8000 stellar/quickstart --testnet
 *
 * The harness reads PLIMSOLL_QUICKSTART_URL (default "http://localhost:8000")
 * and PLIMSOLL_QUICKSTART_INDEXER_URL (default "http://localhost:3000") from
 * the environment.  When neither is set, every integration test using
 * `quickstartOrSkip` is skipped automatically — no failures, no noise.
 */

import type { TestContext } from "vitest";
import { IndexerClient } from "../../src/indexer";
import { PlimsollContracts } from "../../src/contract";

/** RPC URL of a locally running Quickstart node. */
export const QUICKSTART_RPC_URL =
  process.env["PLIMSOLL_QUICKSTART_URL"] ?? "http://localhost:8000/soroban/rpc";

/** Base URL of a locally running plimsoll-indexer pointed at Quickstart. */
export const QUICKSTART_INDEXER_URL =
  process.env["PLIMSOLL_QUICKSTART_INDEXER_URL"] ?? "http://localhost:3000";

/**
 * Network passphrase for a Stellar Quickstart node in `--testnet` mode.
 * Override with PLIMSOLL_QUICKSTART_PASSPHRASE when running standalone.
 */
export const QUICKSTART_PASSPHRASE =
  process.env["PLIMSOLL_QUICKSTART_PASSPHRASE"] ??
  "Test SDF Network ; September 2015";

/** Coverage ledger contract ID deployed to your Quickstart instance. */
export const QUICKSTART_COVERAGE_LEDGER_ID =
  process.env["PLIMSOLL_QUICKSTART_COVERAGE_LEDGER_ID"] ?? "";

/** Reporter registry contract ID deployed to your Quickstart instance. */
export const QUICKSTART_REGISTRY_ID =
  process.env["PLIMSOLL_QUICKSTART_REGISTRY_ID"] ?? "";

const UNREACHABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

function unreachableReason(err: unknown): string | null {
  for (let e: unknown = err, depth = 0; e instanceof Error && depth < 4; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && UNREACHABLE_CODES.has(code)) return code;
    if (e.name === "AbortError" || e.name === "TimeoutError") return e.name;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/**
 * Probe the Quickstart RPC and skip the test when it is unreachable.
 *
 * Returns a connected `IndexerClient` and `PlimsollContracts` instance so
 * callers can proceed immediately after `await quickstartOrSkip(ctx)`.
 */
export async function quickstartOrSkip(ctx: TestContext): Promise<{
  indexer: IndexerClient;
  contracts: PlimsollContracts | null;
}> {
  // Check whether a contract ID was provided; skip without one.
  if (!QUICKSTART_COVERAGE_LEDGER_ID) {
    ctx.skip("PLIMSOLL_QUICKSTART_COVERAGE_LEDGER_ID not set — skipping Quickstart integration");
  }

  const indexer = new IndexerClient(QUICKSTART_INDEXER_URL);

  // Probe: attempt a health check; skip on network failure.
  try {
    await indexer.health({ timeoutMs: 5_000 });
  } catch (err) {
    const reason = unreachableReason(err);
    if (reason !== null) {
      ctx.skip(`Quickstart indexer unreachable (${reason})`);
    }
    // Any other error (e.g. 503) is still a real failure — don't skip.
    throw err;
  }

  const contracts = QUICKSTART_COVERAGE_LEDGER_ID
    ? new PlimsollContracts({
        rpcUrl: QUICKSTART_RPC_URL,
        networkPassphrase: QUICKSTART_PASSPHRASE,
        coverageLedgerId: QUICKSTART_COVERAGE_LEDGER_ID,
        reporterRegistryId: QUICKSTART_REGISTRY_ID,
      })
    : null;

  return { indexer, contracts };
}
