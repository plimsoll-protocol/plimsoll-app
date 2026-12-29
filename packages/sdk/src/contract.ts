import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Keypair,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { GasEstimateCache } from "./cache";
import { RequestDeduplicator } from "./dedupe";
import { RegistryError, describeError, parseContractErrorCode } from "./errors";
import { TESTNET } from "./networks";
import { retry, type RetryOptions, type RetryPolicy } from "./retry";
import type {
  AssetMeta,
  AssetRecord,
  Coverage,
  NetworkConfig,
  ReporterInfo,
  ReserveReport,
  SupplySnapshot,
} from "./types";
import { Role, Tier } from "./types";

// Read-only simulations need a syntactically valid source; it is never funded
// or used to sign.
const READ_SOURCE = Keypair.random().publicKey();

/** Thrown when a contract call fails in simulation (e.g. a contract error). */
export class ContractCallError extends Error {
  /** The contract's error number, when the failure was a contract error; otherwise undefined. */
  readonly code: number | undefined;

  constructor(
    readonly method: string,
    readonly detail: string,
    /** Base64 result XDR from the RPC, when it returned one. */
    readonly resultXdr?: string,
  ) {
    super(`${method} failed: ${detail}`);
    this.name = "ContractCallError";
    this.code = parseContractErrorCode(detail);
  }
}

/** Fee and validity window for a prepared transaction. Defaults: BASE_FEE, 300 seconds. */
export interface PrepareOptions {
  /** Base fee per operation in stroops, as a string or number. */
  fee?: string | number;
  /** Seconds the transaction stays valid. */
  timeoutSeconds?: number;
}

/**
 * Retry behaviour for `submit`.
 *
 * A TRY_AGAIN_LATER answer and a transient transport failure are retried with
 * the same backoff as every other RPC call. An ERROR answer is final and is
 * never retried.
 */
export interface SubmitOptions extends RetryPolicy {
  /** Retries after the first attempt. Default 3. */
  retries?: number;
  /** Alias for `initialDelayMs`, kept for callers of the original API. */
  retryDelayMs?: number;
}

/** Options for building a transaction from a bare operation for simulation. */
export interface SimulateOptions {
  /** Transaction source account. Defaults to a throwaway account for read-only calls. */
  source?: string;
  /** Base fee per operation in stroops, as a string or number. */
  fee?: string | number;
  /** Seconds the transaction stays valid. Default 300. */
  timeoutSeconds?: number;
}

/** Result of a dry-run simulation; nothing is signed or broadcast. */
export interface SimulationResult {
  /** True when the RPC simulated the transaction without an error. */
  ok: boolean;
  /** Decoded native return value, or null when there is none. */
  result: unknown;
  /** RPC simulation error text when `ok` is false. */
  error: string | undefined;
  /** Resource fee in stroops the RPC estimates, as a string. */
  minResourceFee: string;
  /** Authorization entries the call would require. */
  auth: readonly unknown[];
  /** Diagnostic events emitted during simulation. */
  events: readonly unknown[];
}

/** Options for {@link estimateFee}. */
export interface EstimateFeeOptions {
  /**
   * Cache used for successful estimates. The top-level `estimateFee` shares a
   * module cache by default; each `ContractClient` has its own `feeCache`.
   * Pass `false` to simulate every call.
   */
  cache?: GasEstimateCache | false;
}

/** Shared cache for the top-level {@link estimateFee} function. */
const sharedFeeCache = new GasEstimateCache();

/** Clear the shared fee-estimate cache used by the top-level `estimateFee`. */
export function clearFeeEstimateCache(): void {
  sharedFeeCache.clear();
}

/** Stable key for an operation on a network. */
function feeCacheKey(operation: xdr.Operation, networkPassphrase: string): string {
  const encoded: unknown = operation.toXDR("base64");
  const body = typeof encoded === "string" ? encoded : String(encoded);
  return `${networkPassphrase}:${body}`;
}

/** The SAC address of a classic asset on a given network. */
export function sacAddress(code: string, issuer: string, networkPassphrase: string): string {
  return new Asset(code, issuer).contractId(networkPassphrase);
}

export const addr = (a: string) => new Address(a).toScVal();
export const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
export const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const str = (s: string) => nativeToScVal(s, { type: "string" });

export function assertReporterName(name: string): void {
  const bytes = new TextEncoder().encode(name).length;
  if (bytes < 1 || bytes > 64) {
    throw new Error(
      describeError(RegistryError.InvalidName, "registry") ?? "Invalid reporter name",
    );
  }
}

/** 64-char hex → BytesN<32>. */
export function bytes32(hex: string): xdr.ScVal {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("Expected a 32-byte hex hash");
  return xdr.ScVal.scvBytes(Buffer.from(hex, "hex"));
}

export function toHex(v: unknown): string {
  if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
  throw new Error("Expected bytes");
}

export const num = (v: unknown): number => Number(v);
export const big = (v: unknown): bigint => BigInt(v as bigint | number | string);

// ---- decoders: scValToNative output → typed objects ------------------------

export type Raw = Record<string, unknown>;

export function decodeAsset(raw: Raw): AssetRecord {
  return {
    sac: String(raw.sac),
    code: String(raw.code),
    issuer: String(raw.issuer),
    listedAt: num(raw.listed_at),
  };
}

export function decodeSupply(raw: Raw): SupplySnapshot {
  return {
    amount: big(raw.amount),
    ledger: num(raw.ledger),
    timestamp: num(raw.timestamp),
    breakdownHash: toHex(raw.breakdown_hash),
    poster: String(raw.poster),
  };
}

export function decodeReport(raw: Raw): ReserveReport {
  return {
    amount: big(raw.amount),
    asOf: num(raw.as_of),
    postedAt: num(raw.posted_at),
    tier: num(raw.tier) as Tier,
    reporter: String(raw.reporter),
    docHash: toHex(raw.doc_hash),
    docUri: String(raw.doc_uri),
  };
}

export function decodeCoverage(raw: Raw): Coverage {
  return {
    bps: num(raw.bps),
    supply: big(raw.supply),
    reserves: big(raw.reserves),
    tier: num(raw.tier) as Tier,
    supplyLedger: num(raw.supply_ledger),
    supplyTimestamp: num(raw.supply_timestamp),
    reportAsOf: num(raw.report_as_of),
  };
}

/**
 * Decodes the coverage ledger's `asset_metadata` struct. A blank
 * `display_name` falls back to the code, so the result always has a name.
 */
export function decodeAssetMeta(raw: Raw): AssetMeta {
  const code = String(raw.code);
  const displayName = raw.display_name == null ? "" : String(raw.display_name).trim();
  return { code, issuer: String(raw.issuer), displayName: displayName || code };
}

/**
 * Parses what a Stellar Asset Contract's `name()` returns: `"CODE:ISSUER"`
 * for a classic asset, `"native"` for XLM. Throws on anything else.
 */
export function parseSacName(name: string): Pick<AssetMeta, "code" | "issuer"> {
  if (name === "native") return { code: "XLM", issuer: "" };
  const m = /^([a-zA-Z0-9]{1,12}):(G[A-Z2-7]{55})$/.exec(name);
  if (!m || !m[1] || !m[2] || !StrKey.isValidEd25519PublicKey(m[2])) {
    throw new Error(`Not a Stellar Asset Contract name: ${JSON.stringify(name)}`);
  }
  return { code: m[1], issuer: m[2] };
}

/**
 * True when a simulation failed because the contract has no function by that
 * name, as opposed to the function running and returning an error. This is
 * how the SDK tells a contract that predates a view function from one that
 * rejected the call.
 */
export function isMissingFunctionError(err: unknown): boolean {
  if (!(err instanceof ContractCallError) || err.code !== undefined) return false;
  return /non-existent contract function|Error\(WasmVm, MissingValue\)/.test(err.detail);
}

export function decodeReporter(raw: Raw): ReporterInfo {
  return { role: num(raw.role) as Role, name: String(raw.name), addedAt: num(raw.added_at) };
}

export function opt<T>(v: unknown, decode: (r: Raw) => T): T | null {
  return v == null ? null : decode(v as Raw);
}

// ---- client ----------------------------------------------------------------

export interface ReservePostArgs {
  reporter: string;
  sac: string;
  /** Smallest units. */
  amount: bigint;
  /** Unix seconds. */
  asOf: number;
  docHash: string;
  docUri: string;
}

/** Shared RPC plumbing: simulated reads and prepared (unsigned) transactions. */
export abstract class ContractClient {
  /** Per-client cache of resource-fee estimates, keyed by operation and network. */
  readonly feeCache = new GasEstimateCache();
  private _server: rpc.Server | undefined;
  private readonly inflightReads = new RequestDeduplicator();

  /**
   * @param network The network the client reads from and prepares for.
   * @param retryPolicy Retry behaviour for RPC calls. Defaults to three
   *   retries with exponential backoff; see {@link RetryPolicy}.
   */
  constructor(
    protected readonly network: NetworkConfig,
    protected readonly retryPolicy: RetryPolicy = {},
  ) {
    this._server = undefined;
  }

  get server(): rpc.Server {
    this._server ??= new rpc.Server(this.network.rpcUrl, {
      allowHttp: this.network.rpcUrl.startsWith("http://"),
    });
    return this._server;
  }

  /** Runs one RPC call under the client's retry policy. */
  protected rpc<T>(call: () => Promise<T>): Promise<T> {
    return retry(call, this.retryPolicy);
  }

  protected read(contract: Contract, method: string, args: xdr.ScVal[]): Promise<unknown> {
    const key = `${contract.contractId()}|${method}|${args
      .map((a) => a.toXDR("base64"))
      .join(",")}`;
    return this.inflightReads.run(key, () => this.readUncached(contract, method, args));
  }

  private async readUncached(
    contract: Contract,
    method: string,
    args: xdr.ScVal[],
  ): Promise<unknown> {
    const tx = new TransactionBuilder(new Account(READ_SOURCE, "0"), {
      fee: BASE_FEE,
      networkPassphrase: this.network.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(30)
      .build();
    const sim = await this.rpc(() => this.server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(sim)) {
      throw new ContractCallError(method, sim.error);
    }
    const retval = sim.result?.retval;
    return retval ? scValToNative(retval) : null;
  }

  /**
   * Dry-run a transaction without signing, submitting or broadcasting it.
   *
   * Accepts a prepared transaction XDR (from any `prepare*` method) or a bare
   * operation. Returns the decoded return value, required auth entries,
   * diagnostic events and estimated resource fee. A contract or simulation
   * error is reported as `{ ok: false, error }` instead of thrown.
   */
  async simulate(
    input: string | xdr.Operation,
    opts: SimulateOptions = {},
  ): Promise<SimulationResult> {
    const tx =
      typeof input === "string"
        ? TransactionBuilder.fromXDR(input, this.network.networkPassphrase)
        : await this.buildSimulationTx(input, opts);
    let sim: rpc.Api.SimulateTransactionResponse;
    try {
      sim = await this.server.simulateTransaction(tx);
    } catch (err) {
      return {
        ok: false,
        result: null,
        error: err instanceof Error ? err.message : String(err),
        minResourceFee: "0",
        auth: [],
        events: [],
      };
    }
    if (rpc.Api.isSimulationError(sim)) {
      return {
        ok: false,
        result: null,
        error: sim.error,
        minResourceFee: "0",
        auth: [],
        events: [],
      };
    }
    const retval = sim.result?.retval;
    let result: unknown = null;
    if (retval) {
      try {
        result = scValToNative(retval);
      } catch {
        result = retval;
      }
    }
    return {
      ok: true,
      result,
      error: undefined,
      minResourceFee: String(sim.minResourceFee ?? "0"),
      auth: sim.result?.auth ?? [],
      events: sim.events ?? [],
    };
  }

  /** Dry-run a bare operation. Alias of `simulate(operation, opts)`. */
  simulateOperation(
    operation: xdr.Operation,
    opts: SimulateOptions = {},
  ): Promise<SimulationResult> {
    return this.simulate(operation, opts);
  }

  private async buildSimulationTx(op: xdr.Operation, opts: SimulateOptions) {
    // Bound to a local so the narrowing survives into the retried closure.
    const source = opts.source;
    const account = source
      ? await this.rpc(() => this.server.getAccount(source))
      : new Account(READ_SOURCE, "0");
    return new TransactionBuilder(account, {
      fee: String(opts.fee ?? BASE_FEE),
      networkPassphrase: this.network.networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(opts.timeoutSeconds ?? 300)
      .build();
  }

  protected async prepare(
    source: string,
    op: xdr.Operation,
    opts: PrepareOptions = {},
  ): Promise<string> {
    const [prepared] = await this.prepareBatch(source, [op], opts);
    return prepared!;
  }

  /**
   * Prepares one transaction per operation, in order, from a single account
   * read. Soroban allows only one contract operation per transaction, so a
   * chain of writes cannot share one transaction; instead each operation gets
   * its own prepared (unsigned) transaction and the sequence numbers are
   * assigned in order, so the returned XDRs can be signed and submitted in
   * array order without re-reading the account between them.
   *
   * @throws {Error} when `ops` is empty.
   * @throws {ContractCallError} when preparing an operation fails; the detail
   *   names the operation's 1-based position in the batch.
   */
  async prepareBatch(
    source: string,
    ops: readonly xdr.Operation[],
    opts: PrepareOptions = {},
  ): Promise<string[]> {
    if (ops.length === 0) throw new Error("Cannot prepare a batch with no operations");
    const account = await this.rpc(() => this.server.getAccount(source));
    const prepared: string[] = [];
    for (const [index, op] of ops.entries()) {
      // Reusing the same Account object makes TransactionBuilder assign the
      // next sequence number to each transaction in the batch.
      const tx = new TransactionBuilder(account, {
        fee: String(opts.fee ?? BASE_FEE),
        networkPassphrase: this.network.networkPassphrase,
      })
        .addOperation(op)
        .setTimeout(opts.timeoutSeconds ?? 300)
        .build();
      try {
        prepared.push((await this.rpc(() => this.server.prepareTransaction(tx))).toXDR());
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        throw new ContractCallError(
          "prepare",
          ops.length > 1 ? `operation ${index + 1} of ${ops.length}: ${detail}` : detail,
        );
      }
    }
    return prepared;
  }

  /**
   * Estimates the resource fee in stroops for an operation using simulation.
   * Results are cached per operation and network in `feeCache` so repeated
   * calls do not simulate the same operation again.
   *
   * @param operation The operation to simulate.
   * @returns The resource fee in stroops, or 0 on simulation error.
   */
  async estimateFee(operation: xdr.Operation): Promise<number> {
    return estimateFee(operation, this.server, this.network.networkPassphrase, {
      cache: this.feeCache,
    });
  }
}

/** Simulate one operation and return its fee, or null when simulation fails. */
async function simulateFee(
  operation: xdr.Operation,
  server: rpc.Server,
  networkPassphrase: string,
): Promise<number | null> {
  try {
    const tx = new TransactionBuilder(new Account(READ_SOURCE, "0"), {
      fee: BASE_FEE,
      networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(30)
      .build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      return null;
    }
    return Number(sim.minResourceFee ?? 0);
  } catch {
    return null;
  }
}

/**
 * Estimates the resource fee in stroops for an operation using simulation.
 *
 * Calls `simulateTransaction` on the given server (or TESTNET by default)
 * and returns the resource fee (`minResourceFee`) in stroops.
 * Successful estimates are cached by operation and network passphrase for 60
 * seconds, and concurrent identical calls share one simulation. Failed
 * simulations are not cached. Returns 0 on simulation error or RPC exception
 * (never throws).
 *
 * @param operation The operation to simulate.
 * @param server Optional RPC server instance to simulate on (defaults to TESTNET RPC).
 * @param networkPassphrase Optional network passphrase (defaults to TESTNET passphrase).
 * @param options Optional cache settings; pass `{ cache: false }` to disable caching.
 * @returns The resource fee in stroops, or 0 on simulation error.
 */
export async function estimateFee(
  operation: xdr.Operation,
  server?: rpc.Server,
  networkPassphrase?: string,
  options: EstimateFeeOptions = {},
): Promise<number> {
  const passphrase = networkPassphrase ?? TESTNET.networkPassphrase;
  const cache = options.cache === false ? null : (options.cache ?? sharedFeeCache);

  const run = async (): Promise<number | null> => {
    const s =
      server ??
      new rpc.Server(TESTNET.rpcUrl, {
        allowHttp: TESTNET.rpcUrl.startsWith("http://"),
      });
    return simulateFee(operation, s, passphrase);
  };

  if (!cache) return (await run()) ?? 0;
  const fee = await cache.getOrSet(feeCacheKey(operation, passphrase), run);
  return fee ?? 0;
}

/**
 * Reads the Plimsoll contracts through RPC simulation and builds prepared
 * transactions for the write calls. Signing is left to the caller's wallet.
 */
export class PlimsollContracts extends ContractClient {
  readonly ledger: Contract;
  readonly registry: Contract;

  constructor(
    readonly config: NetworkConfig,
    retryPolicy: RetryPolicy = {},
  ) {
    super(config, retryPolicy);
    this.ledger = new Contract(config.coverageLedgerId);
    this.registry = new Contract(config.reporterRegistryId);
  }

  // -- reads --

  async getAsset(sac: string): Promise<AssetRecord | null> {
    return opt(await this.read(this.ledger, "get_asset", [addr(sac)]), decodeAsset);
  }

  async getSupply(sac: string): Promise<SupplySnapshot | null> {
    return opt(await this.read(this.ledger, "get_supply", [addr(sac)]), decodeSupply);
  }

  /** Every tier's latest report, in one call. */
  async getReports(sac: string): Promise<ReserveReport[]> {
    const v = await this.read(this.ledger, "get_reports", [addr(sac)]);
    return Array.isArray(v) ? v.map((r) => decodeReport(r as Raw)) : [];
  }

  async getReport(sac: string, tier: Tier): Promise<ReserveReport | null> {
    return opt(await this.read(this.ledger, "get_report", [addr(sac), u32(tier)]), decodeReport);
  }

  async coverage(sac: string, minTier: Tier): Promise<Coverage | null> {
    return opt(await this.read(this.ledger, "coverage", [addr(sac), u32(minTier)]), decodeCoverage);
  }

  async isCovered(
    sac: string,
    minBps: number,
    maxAgeSeconds: number,
    minTier: Tier,
  ): Promise<boolean> {
    const v = await this.read(this.ledger, "is_covered", [
      addr(sac),
      u32(minBps),
      u64(maxAgeSeconds),
      u32(minTier),
    ]);
    return v === true;
  }

  /**
   * Code, issuer and display name of an asset, for labelling it in a UI.
   *
   * Asks the coverage ledger's `asset_metadata(sac)` view first. A ledger
   * deployed before that function existed has no such entry point; then the
   * name is read from the Stellar Asset Contract itself, whose `name()` is
   * `"CODE:ISSUER"`, and `displayName` is the code. The parsed code and issuer
   * are checked against the address they were read from, so a contract that
   * is not the SAC it claims to be is refused rather than mislabelled.
   *
   * Any other failure, such as a contract error from `asset_metadata`, is
   * thrown as {@link ContractCallError}, not masked by the fallback.
   *
   * @param sac The asset's Stellar Asset Contract address (C…).
   * @returns `{ code, issuer, displayName }`; `issuer` is `""` for native XLM.
   * @throws {ContractCallError} when a read fails for a reason other than a missing function.
   * @throws {Error} when the fallback finds a contract that is not a Stellar Asset Contract.
   *
   * @example
   * ```ts
   * const meta = await plimsoll.getAssetMetadata(TESTNET.assets.PUSD!.sac);
   * console.log(`${meta.displayName} (${meta.code}) issued by ${meta.issuer}`);
   * ```
   */
  async getAssetMetadata(sac: string): Promise<AssetMeta> {
    try {
      const v = await this.read(this.ledger, "asset_metadata", [addr(sac)]);
      if (v != null) return decodeAssetMeta(v as Raw);
    } catch (err) {
      if (!isMissingFunctionError(err)) throw err;
    }
    return this.assetMetadataFromSac(sac);
  }

  /** The fallback for {@link getAssetMetadata}: the SAC's own `name()`. */
  private async assetMetadataFromSac(sac: string): Promise<AssetMeta> {
    const name = await this.read(new Contract(sac), "name", []);
    const { code, issuer } = parseSacName(String(name));
    const asset = issuer ? new Asset(code, issuer) : Asset.native();
    if (asset.contractId(this.network.networkPassphrase) !== sac) {
      throw new Error(`${sac} is not the Stellar Asset Contract for ${code}:${issuer || "native"}`);
    }
    return { code, issuer, displayName: code };
  }

  async getReporter(address: string): Promise<ReporterInfo | null> {
    return opt(await this.read(this.registry, "get_reporter", [addr(address)]), decodeReporter);
  }

  /**
   * Read the issuer-appointed delegate for a listed asset.
   *
   * @param sac The asset's Stellar Asset Contract address.
   * @returns The delegate address, or `null` when the issuer has not appointed one.
   */
  async getIssuerDelegate(sac: string): Promise<string | null> {
    const value = await this.read(this.ledger, "get_issuer_delegate", [addr(sac)]);
    return value == null ? null : String(value);
  }

  /**
   * Read a pending administrator handover for one of this network's Plimsoll contracts.
   *
   * Current Plimsoll contracts require both the current and new administrator to
   * authorize `transfer_admin` in the same transaction, so a handover cannot be
   * pending and this method returns `null`.
   *
   * @param contractAddress Coverage ledger or reporter registry address.
   * @returns `null`, because current Plimsoll contracts do not stage admin transfers.
   * @throws {RangeError} If `contractAddress` is not this client's ledger or registry.
   */
  async getPendingAdminTransfer(contractAddress: string): Promise<string | null> {
    if (
      contractAddress !== this.ledger.contractId() &&
      contractAddress !== this.registry.contractId()
    ) {
      throw new RangeError(
        "contractAddress must be this client's coverage ledger or reporter registry",
      );
    }
    return null;
  }

  /**
   * Share of total coverage, in percent, that a reporter has contributed to an asset.
   *
   * Reads every report for the asset, sums the reserves each report carries, and
   * divides the reporter's latest report at or above `minTier` by the total reserves
   * from the coverage ledger at that tier.
   *
   * Returns 0 when the reporter has not posted a report at or above `minTier`, or
   * when the coverage ledger has no reading yet.
   *
   * @param reporter The on-chain Stellar address of the reporter.
   * @param sac The Stellar Asset Contract address of the asset.
   * @param minTier The weakest tier to count; defaults to {@link Tier.Transcribed}.
   * @returns The reporter's share of total reserves as a percent, e.g. `25.0` for a quarter.
   *
   * @example
   * ```ts
   * const share = await plimsoll.getReporterContributionPct(
   *   "GBIE3ANCRVCBWETUZXWYKRMP27LQVJHX757XXAQUT3LYHVTNFPPPXEY4",
   *   TESTNET.assets.PUSD!.sac,
   * );
   * console.log(share.toFixed(1)); // e.g. "100.0" when the issuer is the only reporter
   * ```
   */
  async getReporterContributionPct(
    reporter: string,
    sac: string,
    minTier: Tier = Tier.Transcribed,
  ): Promise<number> {
    const reports = await this.getReports(sac);
    const cov = await this.coverage(sac, minTier);
    if (!cov || cov.reserves === 0n) return 0;

    // Latest report by this reporter at or above minTier.
    let reporterAmount = 0n;
    for (const r of reports) {
      if (r.reporter === reporter && r.tier >= minTier) {
        reporterAmount = r.amount;
      }
    }
    return Number((reporterAmount * 100n) / cov.reserves);
  }

  /** Tracked stake of a reporter, in stroops (0 when none recorded). */
  async stakeOf(reporter: string): Promise<bigint> {
    const v = await this.read(this.registry, "stake_of", [addr(reporter)]);
    return typeof v === "bigint" ? v : BigInt(String(v ?? 0));
  }

  async registryAdmin(): Promise<string> {
    return String(await this.read(this.registry, "admin", []));
  }

  async ledgerAdmin(): Promise<string> {
    return String(await this.read(this.ledger, "admin", []));
  }

  /**
   * Dry-run `is_covered` through Soroban simulation without signing or
   * submitting a transaction. Returns the boolean the contract would return,
   * or throws {@link ContractCallError} when the contract rejects the call
   * (e.g. the asset is not listed or a parameter is out of range).
   *
   * @param sac - SAC address of the asset
   * @param minBps - minimum coverage BPS required
   * @param maxAgeSeconds - maximum age for reserve reports and supply snapshots
   * @param minTier - minimum report tier
   *
   * @example
   * ```ts
   * const covered = await contracts.simulateCoverage(
   *   pusdSac,
   *   10_000,
   *   7 * 24 * 3600,
   *   Tier.AuditorSigned,
   * );
   * console.log(covered); // true | false
   * ```
   */
  async simulateCoverage(
    sac: string,
    minBps: number,
    maxAgeSeconds: number,
    minTier: Tier,
  ): Promise<boolean> {
    const v = await this.read(this.ledger, "is_covered", [
      addr(sac),
      u32(minBps),
      u64(maxAgeSeconds),
      u32(minTier),
    ]);
    return v === true;
  }

  /**
   * Dry-run any prepared write transaction without broadcasting it.
   *
   * Convenience wrapper around {@link simulate} for a prepared XDR returned by
   * `prepareListAsset`, `preparePostReserve`, `prepareDisputeReport`, etc.
   */
  simulatePrepared(xdrString: string): Promise<SimulationResult> {
    return this.simulate(xdrString);
  }

  // -- writes: return prepared, unsigned transaction XDR --
  //
  // Each write also has an `*Operation` builder returning the raw operation,
  // so writes can be composed with `transaction(source)` (see
  // PlimsollTransactionBuilder) or `prepareBatch` instead of prepared one by
  // one. The `prepare*` methods are unchanged single-operation shortcuts.

  /** Starts a composable chain of writes from `source`. See {@link PlimsollTransactionBuilder}. */
  transaction(source: string): PlimsollTransactionBuilder {
    return new PlimsollTransactionBuilder(this, source);
  }

  /** The `dispute_report` operation for the report identified by SAC and timestamp. */
  disputeReportOperation(watcher: string, sac: string, asOf: number | bigint): xdr.Operation {
    return this.ledger.call("dispute_report", addr(watcher), addr(sac), u64(asOf));
  }

  /** Dispute the report identified by SAC and its Unix timestamp in seconds. */
  async prepareDisputeReport(
    watcher: string,
    sac: string,
    asOf: number | bigint,
    opts?: PrepareOptions,
  ): Promise<string> {
    return this.prepare(watcher, this.disputeReportOperation(watcher, sac, asOf), opts);
  }

  /** The `list_asset` operation for a classic asset's SAC address. */
  listAssetOperation(sac: string): xdr.Operation {
    return this.ledger.call("list_asset", addr(sac));
  }

  /** List a classic asset by SAC address. Anyone may call it. */
  async prepareListAsset(source: string, sac: string, opts?: PrepareOptions): Promise<string> {
    return this.prepare(source, this.listAssetOperation(sac), opts);
  }

  /** The operation deploying the SAC for a classic asset. */
  deploySacOperation(code: string, issuer: string): xdr.Operation {
    return Operation.createStellarAssetContract({ asset: new Asset(code, issuer) });
  }

  /** Deploy the SAC for a classic asset (needed once per asset per network). */
  async prepareDeploySac(
    source: string,
    code: string,
    issuer: string,
    opts?: PrepareOptions,
  ): Promise<string> {
    return this.prepare(source, this.deploySacOperation(code, issuer), opts);
  }

  /**
   * Builds the `post_reserve` operation.
   *
   * @param a The reserve report parameters.
   * @returns The `xdr.Operation` for posting reserves.
   */
  postReserveOperation(a: ReservePostArgs): xdr.Operation {
    return this.ledger.call(
      "post_reserve",
      addr(a.reporter),
      addr(a.sac),
      i128(a.amount),
      u64(a.asOf),
      bytes32(a.docHash),
      str(a.docUri),
    );
  }

  /** Post a reserve figure. The reporter must be the transaction source. */
  async preparePostReserve(a: ReservePostArgs, opts?: PrepareOptions): Promise<string> {
    return this.prepare(a.reporter, this.postReserveOperation(a), opts);
  }

  /**
   * Prepare one signed transaction per entry. All entries must share the same
   * reporter address. Returns the prepared (unsigned) XDR for each in order.
   * Soroban allows exactly one InvokeHostFunctionOp per transaction, so each
   * report becomes its own transaction ready for sequential signing and
   * submission.
   *
   * @throws {Error} When `entries` is empty or reporters differ across entries.
   */
  async prepareBatchPostReserve(
    entries: ReservePostArgs[],
    opts?: PrepareOptions,
  ): Promise<string[]> {
    if (entries.length === 0) throw new Error("entries must not be empty");
    const reporter = entries[0]!.reporter;
    if (entries.some((e) => e.reporter !== reporter)) {
      throw new Error("all entries must share the same reporter address");
    }
    return Promise.all(entries.map((e) => this.preparePostReserve(e, opts)));
  }

  /** The `set_reporter` operation. Validates the name like {@link prepareSetReporter}. */
  setReporterOperation(reporter: string, role: Role, name: string): xdr.Operation {
    assertReporterName(name);
    return this.registry.call("set_reporter", addr(reporter), u32(role), str(name));
  }

  /** The `set_issuer_delegate` operation; pass `null` to revoke the current delegate. */
  setIssuerDelegateOperation(sac: string, delegate: string | null): xdr.Operation {
    return this.ledger.call(
      "set_issuer_delegate",
      addr(sac),
      delegate === null ? nativeToScVal(null) : addr(delegate),
    );
  }

  /** Prepare an issuer-delegate appointment or revocation for the asset's issuer. */
  async prepareSetIssuerDelegate(
    issuer: string,
    sac: string,
    delegate: string | null,
    opts?: PrepareOptions,
  ): Promise<string> {
    return this.prepare(issuer, this.setIssuerDelegateOperation(sac, delegate), opts);
  }

  async prepareSetReporter(
    admin: string,
    reporter: string,
    role: Role,
    name: string,
    opts?: PrepareOptions,
  ): Promise<string> {
    return this.prepare(admin, this.setReporterOperation(reporter, role, name), opts);
  }

  /** The `revoke` operation for a reporter. */
  revokeOperation(reporter: string): xdr.Operation {
    return this.registry.call("revoke", addr(reporter));
  }

  async prepareRevoke(admin: string, reporter: string, opts?: PrepareOptions): Promise<string> {
    return this.prepare(admin, this.revokeOperation(reporter), opts);
  }

  /**
   * Deposit into a reporter's tracked stake (`top_up_stake`). Registry-admin
   * only; this records stake, it does not transfer tokens.
   */
  async prepareTopUpStake(
    admin: string,
    reporter: string,
    amountStroops: bigint,
    opts?: PrepareOptions,
  ): Promise<string> {
    if (amountStroops <= 0n) throw new RangeError("stake amount must be positive");
    return this.prepare(
      admin,
      this.registry.call("top_up_stake", addr(reporter), i128(amountStroops)),
      opts,
    );
  }

  /** Withdraw from tracked stake (`reduce_stake`). Registry-admin only. */
  async prepareReduceStake(
    admin: string,
    reporter: string,
    amountStroops: bigint,
    opts?: PrepareOptions,
  ): Promise<string> {
    if (amountStroops <= 0n) throw new RangeError("stake amount must be positive");
    return this.prepare(
      admin,
      this.registry.call("reduce_stake", addr(reporter), i128(amountStroops)),
      opts,
    );
  }

  /** Prepare a dispute_report transaction on the coverage ledger by tier. */
  async prepareDisputeReportByTier(
    disputer: string,
    sac: string,
    tier: Tier,
    opts?: PrepareOptions,
  ): Promise<string> {
    return this.prepare(
      disputer,
      this.ledger.call("dispute_report", addr(disputer), addr(sac), u32(tier)),
      opts,
    );
  }

  /** Submit a signed transaction and wait for it to land. Returns the hash. */
  async submit(signedXdr: string, opts: SubmitOptions = {}): Promise<string> {
    const tx = TransactionBuilder.fromXDR(signedXdr, this.network.networkPassphrase);
    const retryOptions: RetryOptions<rpc.Api.SendTransactionResponse> = {
      ...this.retryPolicy,
      ...opts,
      shouldRetryResult: (response) => response.status === "TRY_AGAIN_LATER",
    };
    const initialDelayMs =
      opts.initialDelayMs ?? opts.retryDelayMs ?? this.retryPolicy.initialDelayMs;
    if (initialDelayMs !== undefined) retryOptions.initialDelayMs = initialDelayMs;

    // TRY_AGAIN_LATER is the RPC asking for a retry: back off, then surface it.
    const sent = await retry(() => this.server.sendTransaction(tx), retryOptions);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      throw new ContractCallError(
        "submit",
        `status ${sent.status}`,
        sent.errorResult?.toXDR("base64"),
      );
    }
    const final = await this.server.pollTransaction(sent.hash, { attempts: 30 });
    if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      const resultXdr =
        "resultXdr" in final && final.resultXdr ? final.resultXdr.toXDR("base64") : undefined;
      throw new ContractCallError("submit", `transaction ${sent.hash} ${final.status}`, resultXdr);
    }
    return sent.hash;
  }
}

/**
 * A composable chain of Plimsoll writes from one source account.
 *
 * Chain operations in the order they should land, then `build()` to prepare
 * them. Soroban allows only one contract operation per transaction, so
 * `build()` returns one prepared (unsigned) transaction XDR per operation,
 * with sequence numbers assigned in chain order from a single account read:
 * sign each XDR and submit them in array order.
 *
 * @example
 * ```ts
 * const xdrs = await plimsoll
 *   .transaction(reporter)
 *   .listAsset(sac)
 *   .postReserve({ reporter, sac, amount, asOf, docHash, docUri })
 *   .build();
 * for (const xdr of xdrs) await plimsoll.submit(await wallet.sign(xdr));
 * ```
 */
export class PlimsollTransactionBuilder {
  private readonly ops: xdr.Operation[] = [];

  constructor(
    private readonly contracts: PlimsollContracts,
    /** The account every transaction in the chain is sourced from. */
    readonly source: string,
  ) {}

  /** Number of operations chained so far. */
  get operationCount(): number {
    return this.ops.length;
  }

  /** The chained operations, in order. A copy; mutating it does not affect the builder. */
  get operations(): readonly xdr.Operation[] {
    return [...this.ops];
  }

  /** Chains a raw operation, e.g. from an `*Operation` builder or another contract. */
  addOperation(op: xdr.Operation): this {
    this.ops.push(op);
    return this;
  }

  /** Chains several raw operations, in array order. */
  addOperations(ops: readonly xdr.Operation[]): this {
    this.ops.push(...ops);
    return this;
  }

  /** Chains `list_asset` for a classic asset's SAC address. */
  listAsset(sac: string): this {
    return this.addOperation(this.contracts.listAssetOperation(sac));
  }

  /** Chains deploying the SAC for a classic asset. */
  deploySac(code: string, issuer: string): this {
    return this.addOperation(this.contracts.deploySacOperation(code, issuer));
  }

  /** Chains `post_reserve`. The reporter must be this builder's source. */
  postReserve(a: ReservePostArgs): this {
    return this.addOperation(this.contracts.postReserveOperation(a));
  }

  /** Chains `dispute_report` from this builder's source as the watcher. */
  disputeReport(sac: string, asOf: number | bigint): this {
    return this.addOperation(this.contracts.disputeReportOperation(this.source, sac, asOf));
  }

  /** Chains `set_reporter`. This builder's source must be the registry admin. */
  setReporter(reporter: string, role: Role, name: string): this {
    return this.addOperation(this.contracts.setReporterOperation(reporter, role, name));
  }

  /** Chains `revoke` for a reporter. This builder's source must be the registry admin. */
  revoke(reporter: string): this {
    return this.addOperation(this.contracts.revokeOperation(reporter));
  }

  /**
   * Prepares the chain: one unsigned transaction XDR per operation, in chain
   * order with consecutive sequence numbers. Submit them in array order.
   *
   * @throws {Error} when no operations were chained.
   */
  async build(opts?: PrepareOptions): Promise<string[]> {
    if (this.ops.length === 0) {
      throw new Error("Cannot build a transaction chain with no operations");
    }
    return this.contracts.prepareBatch(this.source, this.ops, opts);
  }
}
