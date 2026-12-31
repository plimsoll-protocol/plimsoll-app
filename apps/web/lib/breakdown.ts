import { matchesHash, parseBreakdown, type SupplyBreakdown } from "@plimsoll/sdk";
import { config } from "./config";
import { indexer } from "./data";
import { logger } from "./logger";

export interface LoadedBreakdown {
  breakdown: SupplyBreakdown;
  /** True when the bytes hash to the value the poster recorded on-chain. */
  verified: boolean;
  source: "indexer" | "archive";
}

const ARCHIVE_TIMEOUT_MS = 10_000;

/** Where the published copy of a breakdown lives, or null for a malformed hash. */
export function archiveUrl(hash: string, base: string = config.breakdownArchiveUrl): string | null {
  if (!base || !/^[0-9a-f]{64}$/.test(hash)) return null;
  return `${base.replace(/\/+$/, "")}/${hash}.json`;
}

async function fromArchive(hash: string): Promise<Uint8Array | null> {
  const url = archiveUrl(hash);
  if (!url) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(ARCHIVE_TIMEOUT_MS) });
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
}

/**
 * The per-bucket supply count behind an on-chain `breakdown_hash`, or null
 * when no source has it.
 *
 * Any host can serve it, because the bytes are checked against the hash on
 * chain: the indexer is asked first when one is configured, then the archive
 * of files the supply poster publishes with each snapshot.
 */
export async function loadBreakdown(hash: string): Promise<LoadedBreakdown | null> {
  const sources: [LoadedBreakdown["source"], () => Promise<Uint8Array | null>][] = [
    ["indexer", async () => (indexer ? indexer.breakdown(hash) : null)],
    ["archive", () => fromArchive(hash)],
  ];
  for (const [source, read] of sources) {
    try {
      const bytes = await read();
      if (!bytes) continue;
      return {
        breakdown: parseBreakdown(bytes),
        verified: await matchesHash(bytes, hash),
        source,
      };
    } catch (err) {
      logger.warn(`Could not read breakdown ${hash} from the ${source}`, err);
    }
  }
  return null;
}
