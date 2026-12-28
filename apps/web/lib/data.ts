import {
  IndexerClient,
  IndexerError,
  Role,
  Tier,
  tierFromName,
  type IndexerAsset,
  type IndexerHealth,
  type IndexerReporter,
  type IndexerSource,
  type IndexerToml,
} from "@plimsoll/sdk";
import { config } from "./config";
import { exposePlimsollDebug, trackSdkCalls } from "./debug";

export type IndexerStatusState = "ok" | "lagging" | "unreachable";

export interface IndexerStatus {
  state: IndexerStatusState;
  health?: IndexerHealth;
  lastEventAgeSeconds?: number;
}
import { withCircuitBreaker } from "./indexer-breaker";
import { logger } from "./logger";
import {
  REPORTS_PAGE_LIMIT,
  collectReporterReports,
  latestReportsBy,
  summariseReporterAssets,
  type ReporterAsset,
} from "./reporter-profile";

/**
 * How a figure reached us. Not the same as AssetView.source, which says which
 * service answered: a figure read from the indexer may still have been
 * recovered from contract state rather than observed in an event, and then no
 * transaction can be shown for it.
 */
export type Origin = IndexerSource;

/** One report, normalised from either source. Times are unix seconds. */
export interface ReportView {
  tier: Tier;
  amount: bigint;
  asOf: number;
  postedAt: number;
  reporter: string;
  docHash: string;
  docUri: string;
  txHash?: string;
  origin: Origin;
}

export interface SupplyView {
  amount: bigint;
  ledger: number;
  postedAt: number;
  breakdownHash: string;
  poster: string;
  txHash?: string;
  origin: Origin;
}

export interface CoverageView {
  bps: number;
  tier: Tier;
  supply: bigint;
  reserves: bigint;
  supplyPostedAt: number;
  reportAsOf: number;
}

export interface AssetView {
  sac: string;
  code: string;
  issuer: string;
  supply: SupplyView | null;
  reports: Partial<Record<Tier, ReportView>>;
  coverage: CoverageView | null;
  toml: IndexerToml | null;
  source: "indexer" | "chain";
}

type Contracts = InstanceType<(typeof import("@plimsoll/sdk"))["PlimsollContracts"]>;
let contractsPromise: Promise<Contracts> | null = null;

/**
 * The contract client, imported on first use. Constructing it pulls the
 * stellar-sdk transaction builder into the bundle, so pages that are only
 * reading already-indexed data never pay for it.
 */
export function getContracts(): Promise<Contracts> {
  contractsPromise ??= import("@plimsoll/sdk")
    .then(({ PlimsollContracts }) => new PlimsollContracts(config.network))
    .catch((err: unknown) => {
      contractsPromise = null;
      throw err;
    });
  return contractsPromise;
}
// A sleeping free-tier indexer can take a minute to wake; fall back to the
// chain rather than leave the page loading.
const INDEXER_TIMEOUT_MS = 8_000;
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(INDEXER_TIMEOUT_MS) });
// After one unanswered request, the rest of the page's indexer reads go
// straight to the chain for a minute instead of each waiting out the timeout.
const INDEXER_COOLDOWN_MS = 60_000;
const indexerFetch = withCircuitBreaker(fetchWithTimeout, { cooldownMs: INDEXER_COOLDOWN_MS });

const indexerClient = config.indexerUrl ? new IndexerClient(config.indexerUrl, indexerFetch) : null;
export const indexer = indexerClient ? trackSdkCalls(indexerClient, "indexer") : null;

// The contract client is imported on first use, so the debug handle is
// attached once it resolves rather than at module load. exposePlimsollDebug
// is a no-op outside development, so this never costs a production bundle.
if (process.env.NODE_ENV === "development") {
  void getContracts().then((contracts) => {
    exposePlimsollDebug({ contracts, indexer }, config);
  });
}

const secs = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

export function fromIndexer(a: IndexerAsset): AssetView {
  const reports: AssetView["reports"] = {};
  for (const r of Object.values(a.reports)) {
    if (!r) continue;
    const tier = tierFromName(r.tier);
    if (tier === undefined) continue;
    reports[tier] = {
      tier,
      amount: BigInt(r.amount),
      asOf: secs(r.as_of),
      postedAt: secs(r.posted_at),
      reporter: r.reporter,
      docHash: r.doc_hash,
      docUri: r.doc_uri,
      txHash: r.tx_hash,
      origin: r.source ?? "event",
    };
  }
  const c = a.coverage;
  return {
    sac: a.sac,
    code: a.code,
    issuer: a.issuer,
    supply: a.supply && {
      amount: BigInt(a.supply.amount),
      ledger: a.supply.ledger,
      postedAt: secs(a.supply.posted_at),
      breakdownHash: a.supply.breakdown_hash,
      poster: a.supply.poster,
      txHash: a.supply.tx_hash,
      origin: a.supply.source ?? "event",
    },
    reports,
    coverage: c && {
      bps: c.bps ?? 4_294_967_295,
      tier: tierFromName(c.tier) ?? Tier.Transcribed,
      supply: BigInt(c.supply),
      reserves: BigInt(c.reserves),
      supplyPostedAt: secs(c.supply_posted_at),
      reportAsOf: secs(c.report_as_of),
    },
    toml: a.toml,
    source: "indexer",
  };
}

/** Read one asset straight from the contracts. */
export async function loadFromChain(sac: string): Promise<AssetView | null> {
  const contracts = await getContracts();
  const asset = await contracts.getAsset(sac);
  if (!asset) return null;
  const [supply, coverage, reportList] = await Promise.all([
    contracts.getSupply(sac),
    contracts.coverage(sac, Tier.Transcribed),
    contracts.getReports(sac),
  ]);
  const reports: AssetView["reports"] = {};
  // Read from contract state, so there is no event or transaction behind these.
  for (const r of reportList) if (r) reports[r.tier] = { ...r, origin: "chain" };
  return {
    sac,
    code: asset.code,
    issuer: asset.issuer,
    supply: supply && {
      amount: supply.amount,
      ledger: supply.ledger,
      postedAt: supply.timestamp,
      breakdownHash: supply.breakdownHash,
      poster: supply.poster,
      origin: "chain",
    },
    reports,
    coverage: coverage && {
      bps: coverage.bps,
      tier: coverage.tier,
      supply: coverage.supply,
      reserves: coverage.reserves,
      supplyPostedAt: coverage.supplyTimestamp,
      reportAsOf: coverage.reportAsOf,
    },
    toml: null,
    source: "chain",
  };
}

/**
 * Every registered reporter, or null when no indexer is configured: the
 * registry is keyed by address, so the chain can answer "what is this address"
 * but cannot list the addresses that have been registered.
 */
export async function loadReporters(): Promise<IndexerReporter[] | null> {
  if (!indexer) return null;
  return indexer.reporters();
}

/**
 * Health and lag status of the indexer.
 * Returns null immediately if no indexer URL is configured, making no network request.
 */
export async function loadIndexerStatus(
  client: IndexerClient | null = indexer,
  nowSecs = Math.floor(Date.now() / 1000),
): Promise<IndexerStatus | null> {
  if (!client || (client === indexer && !config.indexerUrl)) return null;
  try {
    const health = await client.health({ timeoutMs: 5_000 });
    let lastEventAgeSeconds: number | undefined;
    if (typeof health.last_event_age_seconds === "number") {
      lastEventAgeSeconds = health.last_event_age_seconds;
    } else if (typeof health.lag_seconds === "number") {
      lastEventAgeSeconds = health.lag_seconds;
    } else if (typeof health.last_event_at === "string") {
      const parsed = Date.parse(health.last_event_at);
      if (!Number.isNaN(parsed)) {
        lastEventAgeSeconds = Math.max(0, Math.floor(nowSecs - parsed / 1000));
      }
    }

    const isLagging =
      health.status === "lagging" ||
      (typeof lastEventAgeSeconds === "number" && lastEventAgeSeconds > 60) ||
      (typeof health.lag_ledgers === "number" && health.lag_ledgers > 10);

    if (isLagging) {
      return {
        state: "lagging",
        health,
        lastEventAgeSeconds,
      };
    }

    if (health.status === "ok") {
      return {
        state: "ok",
        health,
        lastEventAgeSeconds,
      };
    }

    return {
      state: "unreachable",
      health,
      lastEventAgeSeconds,
    };
  } catch {
    return {
      state: "unreachable",
    };
  }
}

export interface ReporterAssets {
  assets: ReporterAsset[];
  /**
   * "history": every report, from the indexer's reporter reports endpoint.
   * "latest": that endpoint is not served by this indexer, so only the
   * reporter's current latest report per tier on each asset was seen.
   */
  basis: "history" | "latest";
  /** False when the history walk stopped before the oldest report. */
  complete: boolean;
}

/**
 * Every asset a reporter has posted at least one report on, with the asset's
 * latest coverage. Null when no indexer is configured: the contracts keep only
 * the latest report per tier, keyed by asset, so the chain cannot answer which
 * assets an address has reported on.
 */
export async function loadReporterAssets(address: string): Promise<ReporterAssets | null> {
  if (!indexer) return null;
  const client = indexer;
  const [assets, history] = await Promise.all([
    client.listAssets(),
    collectReporterReports((before) =>
      client.reporterReports(address, { limit: REPORTS_PAGE_LIMIT, before }),
    ).catch((err: unknown) => {
      // An indexer older than the endpoint answers 404 for the route itself.
      if (err instanceof IndexerError && err.status === 404) return null;
      throw err;
    }),
  ]);
  if (history) {
    return {
      assets: summariseReporterAssets(history.reports, assets),
      basis: "history",
      complete: history.complete,
    };
  }
  return {
    assets: summariseReporterAssets(latestReportsBy(address, assets), assets),
    basis: "latest",
    complete: true,
  };
}

/** All assets: from the indexer when configured, otherwise from the chain. */
export async function loadAssets(): Promise<AssetView[]> {
  if (indexer) {
    try {
      const listed = await indexer.listAssets();
      // An empty list from a freshly rebuilt indexer is not proof that nothing
      // is listed on-chain; fall through to the contracts.
      if (listed.length > 0) return listed.map(fromIndexer);
    } catch (err) {
      logger.warn("Indexer unavailable, reading from chain", err);
    }
  }
  const all = await Promise.all(
    config.chainAssets.map((sac) => loadFromChain(sac).catch(() => null)),
  );
  return all.filter((a): a is AssetView => a !== null);
}

export async function loadAsset(sac: string): Promise<AssetView | null> {
  if (indexer) {
    try {
      return fromIndexer(await indexer.getAsset(sac));
    } catch (err) {
      logger.warn("Indexer unavailable, reading from chain", err);
    }
  }
  return loadFromChain(sac);
}

/**
 * Registry names for reporter addresses, so a report can say who signed it
 * rather than only showing a truncated address.
 *
 * Cached for the life of the page: the registry changes when an admin
 * registers or revokes a reporter, which is rare, and a dashboard would
 * otherwise re-ask for the same handful of addresses on every navigation. A
 * name that is absent is cached too, so an unregistered address is asked about
 * once.
 */
const nameCache = new Map<string, string | null>();
const roleCache = new Map<string, IndexerReporter["role"] | null>();

function roleFromEnum(role: Role | string | undefined): IndexerReporter["role"] | null {
  if (role === Role.Auditor || role === "auditor") return "auditor";
  if (role === Role.Transcriber || role === "transcriber") return "transcriber";
  if (role === Role.SupplyPoster || role === "supply_poster") return "supply_poster";
  return null;
}

export async function loadReporterNames(
  addresses: readonly string[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(addresses)].filter((a) => a.length > 0);
  const missing = wanted.filter((a) => !nameCache.has(a));

  if (missing.length > 0) {
    if (indexer) {
      try {
        // One request covers every reporter, so ask once however many are missing.
        const all = await indexer.reporters();
        for (const r of all) {
          nameCache.set(r.address, r.name);
          roleCache.set(r.address, roleFromEnum(r.role));
        }
        for (const a of missing) if (!nameCache.has(a)) nameCache.set(a, null);
      } catch (err) {
        logger.warn("Indexer unavailable, reading reporter names from chain", err);
      }
    }
    const stillMissing = missing.filter((a) => !nameCache.has(a));
    const contracts = stillMissing.length > 0 ? await getContracts() : null;
    await Promise.all(
      stillMissing.map(async (a) => {
        try {
          const info = await contracts?.getReporter(a);
          nameCache.set(a, info?.name ?? null);
          roleCache.set(a, roleFromEnum(info?.role));
        } catch (err) {
          // Leave it uncached: a failed read is not evidence of no name.
          logger.warn(`Could not read the registry name for ${a}`, err);
        }
      }),
    );
  }

  const out = new Map<string, string>();
  for (const a of wanted) {
    const name = nameCache.get(a);
    if (name) out.set(a, name);
  }
  return out;
}

/**
 * Registry roles for reporter addresses, so report rows can show the
 * verification badge of audited reporters. Uses the same short-lived cache as
 * loadReporterNames; an absent entry is cached as null too.
 */
export async function loadReporterRoles(
  addresses: readonly string[],
): Promise<Map<string, IndexerReporter["role"]>> {
  const wanted = [...new Set(addresses)].filter((a) => a.length > 0);
  const missing = wanted.filter((a) => !roleCache.has(a));

  if (missing.length > 0) {
    if (indexer) {
      try {
        const all = await indexer.reporters();
        for (const r of all) {
          nameCache.set(r.address, r.name);
          roleCache.set(r.address, roleFromEnum(r.role));
        }
        for (const a of missing) if (!roleCache.has(a)) roleCache.set(a, null);
      } catch (err) {
        logger.warn("Indexer unavailable, reading reporter roles from chain", err);
      }
    }
    const stillMissing = missing.filter((a) => !roleCache.has(a));
    await Promise.all(
      stillMissing.map(async (a) => {
        try {
          const info = await (await getContracts()).getReporter(a);
          roleCache.set(a, roleFromEnum(info?.role));
          if (info?.name) nameCache.set(a, info.name);
        } catch (err) {
          logger.warn(`Could not read the registry role for ${a}`, err);
        }
      }),
    );
  }

  const out = new Map<string, IndexerReporter["role"]>();
  for (const a of wanted) {
    const role = roleCache.get(a);
    if (role) out.set(a, role);
  }
  return out;
}

export interface SparklineHistoryPoint {
  t: number;
  bps: number;
}

const sparklineCache = new Map<string, SparklineHistoryPoint[]>();

/**
 * Recent coverage points for compact list views. Uses the indexer's report
 * history and the asset's current supply, and caches the result for the life
 * of the page. Returns an empty list when no indexer or supply is available,
 * so a list view can silently omit the sparkline.
 */
export async function loadCoverageSparkline(
  sac: string,
  supply: bigint | null,
  limit = 20,
): Promise<SparklineHistoryPoint[]> {
  if (!indexer || !supply || supply <= 0n) return [];
  const cached = sparklineCache.get(sac);
  if (cached) return cached;
  try {
    const reports = await indexer.reportHistory(sac, limit);
    const pts = reports
      .map((r): SparklineHistoryPoint => {
        const reserves = BigInt(r.amount);
        const bps = Math.min(Number((reserves * 10_000n) / supply), 65535);
        const parsed = Date.parse(r.posted_at);
        return { t: Number.isNaN(parsed) ? 0 : Math.floor(parsed / 1000), bps };
      })
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.bps))
      .sort((a, b) => a.t - b.t);
    sparklineCache.set(sac, pts);
    return pts;
  } catch (err) {
    logger.warn(`Could not load coverage history for ${sac}`, err);
    return [];
  }
}
