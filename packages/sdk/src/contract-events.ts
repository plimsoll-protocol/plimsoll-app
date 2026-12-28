/**
 * Type-safe listener for Soroban contract events emitted by the Plimsoll
 * coverage ledger and reporter registry.
 *
 * Reads events through Soroban RPC `getEvents`, decodes the known contract
 * events into a discriminated union, and polls forward with a cursor.
 */

import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { big, num, toHex, type Raw } from "./contract";
import { TESTNET } from "./networks";
import { Role, Tier, type NetworkConfig } from "./types";

/** Metadata attached to every decoded contract event. */
export interface ContractEventMeta {
  /** RPC event id, unique on the network. */
  id: string;
  /** Address of the contract that emitted the event. */
  contractId: string;
  /** Ledger sequence in which the event was emitted. */
  ledger: number;
  /** Close time of that ledger, as returned by RPC. */
  ledgerClosedAt: string;
  /** Hash of the transaction that emitted the event. */
  txHash: string;
}

/** An asset was listed on the coverage ledger. */
export interface AssetListedContractEvent extends ContractEventMeta {
  type: "asset_listed";
  sac: string;
  code: string;
  issuer: string;
}

/** A new supply snapshot was posted to the coverage ledger. */
export interface SupplyPostedContractEvent extends ContractEventMeta {
  type: "supply_posted";
  sac: string;
  amount: bigint;
  /** Ledger sequence the supply snapshot belongs to. */
  supplyLedger: number;
  breakdownHash: string;
  poster: string;
}

/** A new reserve report was posted to the coverage ledger. */
export interface ReservePostedContractEvent extends ContractEventMeta {
  type: "reserve_posted";
  sac: string;
  tier: Tier;
  amount: bigint;
  asOf: number;
  reporter: string;
  docHash: string;
  docUri: string;
}

/** A contract's admin was transferred. */
export interface AdminTransferredContractEvent extends ContractEventMeta {
  type: "admin_transferred";
  newAdmin: string;
}

/** A reporter was added or updated in the reporter registry. */
export interface ReporterSetContractEvent extends ContractEventMeta {
  type: "reporter_set";
  reporter: string;
  role: Role;
  name: string;
}

/** A reporter was revoked in the reporter registry. */
export interface ReporterRevokedContractEvent extends ContractEventMeta {
  type: "reporter_revoked";
  reporter: string;
}

/** Every contract event the SDK can decode, discriminated by `type`. */
export type PlimsollContractEvent =
  | AssetListedContractEvent
  | SupplyPostedContractEvent
  | ReservePostedContractEvent
  | AdminTransferredContractEvent
  | ReporterSetContractEvent
  | ReporterRevokedContractEvent;

/** Event type names, matching the contract event symbols. */
export type PlimsollContractEventType = PlimsollContractEvent["type"];

/** Handlers keyed by event type. A handler receives only its own event type. */
export interface ContractEventHandlers {
  asset_listed?: (event: AssetListedContractEvent) => void;
  supply_posted?: (event: SupplyPostedContractEvent) => void;
  reserve_posted?: (event: ReservePostedContractEvent) => void;
  admin_transferred?: (event: AdminTransferredContractEvent) => void;
  reporter_set?: (event: ReporterSetContractEvent) => void;
  reporter_revoked?: (event: ReporterRevokedContractEvent) => void;
}

/** Minimal RPC surface the listener needs, so tests can inject a fake. */
export interface ContractEventsRpc {
  getEvents(request: rpc.Api.GetEventsRequest): Promise<rpc.Api.GetEventsResponse>;
  getLatestLedger(): Promise<{ sequence: number }>;
}

/** Options for {@link subscribeContractEvents}. */
export interface ContractEventListenerOptions {
  /** Network whose contracts to watch. Defaults to {@link TESTNET}. */
  network?: NetworkConfig;
  /** Contract addresses to watch. Defaults to the network's ledger and registry. */
  contractIds?: readonly string[];
  /** Ledger to start reading from. Defaults to the latest ledger at start. */
  startLedger?: number;
  /** Resume from a cursor returned by a previous listener. Cannot be combined with `startLedger`. */
  cursor?: string;
  /** Delay between polls, in milliseconds. Default: 5 000. */
  pollIntervalMs?: number;
  /** AbortSignal that stops the listener when aborted. */
  signal?: AbortSignal;
  /** Called when a poll fails or a handler throws. Polling continues. */
  onError?: (error: unknown) => void;
  /** Called whenever the stream advances to a new cursor, so it can be saved. */
  onCursor?: (cursor: string) => void;
  /** RPC client override. */
  server?: ContractEventsRpc;
}

/** Returned by {@link subscribeContractEvents}; call `unsubscribe()` to stop. */
export interface ContractEventSubscription {
  /** Stop polling and ignore any in-flight response. */
  unsubscribe(): void;
}

/** Options for {@link fetchContractEvents}. */
export interface FetchContractEventsOptions {
  network?: NetworkConfig;
  contractIds?: readonly string[];
  startLedger?: number;
  cursor?: string;
  limit?: number;
  server?: ContractEventsRpc;
}

/** One page of decoded contract events and the cursor to continue from. */
export interface ContractEventsPage {
  events: PlimsollContractEvent[];
  cursor: string;
  latestLedger: number;
}

const DEFAULT_POLL_INTERVAL_MS = 5_000;
const DEFAULT_LIMIT = 100;

function contractIdOf(event: rpc.Api.EventResponse): string {
  const id: unknown = event.contractId;
  if (id == null) return "";
  if (typeof id === "string") return id;
  const withFn = id as { contractId?: () => string };
  if (typeof withFn.contractId === "function") return withFn.contractId();
  return String(id);
}

function metaOf(event: rpc.Api.EventResponse): ContractEventMeta {
  return {
    id: event.id,
    contractId: contractIdOf(event),
    ledger: event.ledger,
    ledgerClosedAt: event.ledgerClosedAt,
    txHash: event.txHash,
  };
}

function topicNative(topic: xdr.ScVal | undefined): unknown {
  return topic === undefined ? undefined : scValToNative(topic);
}

function valueNative(value: xdr.ScVal | undefined): unknown {
  return value === undefined ? undefined : scValToNative(value);
}

function asRaw(value: unknown): Raw {
  return typeof value === "object" && value !== null ? (value as Raw) : {};
}

function text(value: unknown): string {
  return String(value);
}

/**
 * Decode one Soroban RPC event into a typed Plimsoll event.
 *
 * Returns `null` for any event the SDK does not recognise or cannot decode,
 * so unknown future events and other contracts' events are safe to skip.
 */
export function decodeContractEvent(event: rpc.Api.EventResponse): PlimsollContractEvent | null {
  try {
    const topics = (event.topic ?? []).map(topicNative);
    const name = topics[0];
    if (typeof name !== "string") return null;
    const meta = metaOf(event);
    const data = asRaw(valueNative(event.value));

    switch (name) {
      case "asset_listed": {
        const sac = topics[1];
        if (sac == null) return null;
        return {
          ...meta,
          type: "asset_listed",
          sac: text(sac),
          code: text(data["code"]),
          issuer: text(data["issuer"]),
        };
      }
      case "supply_posted": {
        const sac = topics[1];
        if (sac == null) return null;
        return {
          ...meta,
          type: "supply_posted",
          sac: text(sac),
          amount: big(data["amount"]),
          supplyLedger: num(data["ledger"]),
          breakdownHash: toHex(data["breakdown_hash"]),
          poster: text(data["poster"]),
        };
      }
      case "reserve_posted": {
        const sac = topics[1];
        const tier = topics[2];
        if (sac == null || tier == null) return null;
        return {
          ...meta,
          type: "reserve_posted",
          sac: text(sac),
          tier: num(tier) as Tier,
          amount: big(data["amount"]),
          asOf: num(data["as_of"]),
          reporter: text(data["reporter"]),
          docHash: toHex(data["doc_hash"]),
          docUri: text(data["doc_uri"]),
        };
      }
      case "admin_transferred": {
        const newAdmin = topics[1];
        if (newAdmin == null) return null;
        return { ...meta, type: "admin_transferred", newAdmin: text(newAdmin) };
      }
      case "reporter_set": {
        const reporter = topics[1];
        if (reporter == null) return null;
        return {
          ...meta,
          type: "reporter_set",
          reporter: text(reporter),
          role: num(data["role"]) as Role,
          name: text(data["name"]),
        };
      }
      case "reporter_revoked": {
        const reporter = topics[1];
        if (reporter == null) return null;
        return { ...meta, type: "reporter_revoked", reporter: text(reporter) };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function rpcServer(network: NetworkConfig): ContractEventsRpc {
  return new rpc.Server(network.rpcUrl, {
    allowHttp: network.rpcUrl.startsWith("http://"),
  });
}

function filtersFor(
  network: NetworkConfig,
  contractIds: readonly string[] | undefined,
): rpc.Api.EventFilter[] {
  return [
    {
      type: "contract",
      contractIds: [...(contractIds ?? [network.coverageLedgerId, network.reporterRegistryId])],
    },
  ];
}

function pageRequest(
  filters: rpc.Api.EventFilter[],
  cursor: string | undefined,
  startLedger: number | undefined,
  limit: number,
): rpc.Api.GetEventsRequest {
  if (cursor !== undefined && startLedger !== undefined) {
    throw new RangeError("Pass either cursor or startLedger, not both");
  }
  if (cursor !== undefined) {
    return { filters, cursor, limit };
  }
  return { filters, startLedger: startLedger ?? 1, limit };
}

/**
 * Fetch and decode one page of contract events from Soroban RPC.
 *
 * @example
 * ```ts
 * const page = await fetchContractEvents({ cursor: savedCursor });
 * for (const event of page.events) console.log(event.type);
 * savedCursor = page.cursor;
 * ```
 */
export async function fetchContractEvents(
  options: FetchContractEventsOptions = {},
): Promise<ContractEventsPage> {
  const network = options.network ?? TESTNET;
  const server = options.server ?? rpcServer(network);
  const filters = filtersFor(network, options.contractIds);
  const request = pageRequest(
    filters,
    options.cursor,
    options.startLedger,
    options.limit ?? DEFAULT_LIMIT,
  );
  const response = await server.getEvents(request);
  const events: PlimsollContractEvent[] = [];
  for (const raw of response.events) {
    if (raw.inSuccessfulContractCall === false) continue;
    const decoded = decodeContractEvent(raw);
    if (decoded) events.push(decoded);
  }
  return { events, cursor: response.cursor, latestLedger: response.latestLedger };
}

/**
 * Subscribe to typed contract events from the Plimsoll contracts.
 *
 * Polls Soroban RPC `getEvents` and dispatches each decoded event to the
 * matching handler in `handlers`. The listener starts at the latest ledger
 * unless `startLedger` or `cursor` is given, then advances with the RPC cursor.
 * Poll errors are reported through `onError`; polling continues.
 *
 * @param handlers Callbacks keyed by event type. Each callback gets its exact event type.
 * @param options Network, contract filter, cursor, polling and abort settings.
 * @returns A subscription whose `unsubscribe()` stops polling.
 *
 * @example
 * ```ts
 * const sub = subscribeContractEvents(
 *   {
 *     reserve_posted: (event) => console.log(event.sac, event.tier, event.amount),
 *     supply_posted: (event) => console.log(event.sac, event.amount),
 *   },
 *   { network: TESTNET, pollIntervalMs: 5_000 },
 * );
 * // later:
 * sub.unsubscribe();
 * ```
 */
export function subscribeContractEvents(
  handlers: ContractEventHandlers,
  options: ContractEventListenerOptions = {},
): ContractEventSubscription {
  const network = options.network ?? TESTNET;
  const server = options.server ?? rpcServer(network);
  const filters = filtersFor(network, options.contractIds);
  const pollIntervalMs = Math.max(0, options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
  const limit = DEFAULT_LIMIT;

  if (options.cursor !== undefined && options.startLedger !== undefined) {
    throw new RangeError("Pass either cursor or startLedger, not both");
  }

  let stopped = false;
  let cursor = options.cursor;
  let startLedger = options.startLedger;
  let initialized = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function stop(): void {
    if (stopped) return;
    stopped = true;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    options.signal?.removeEventListener("abort", stop);
  }

  async function poll(): Promise<void> {
    if (stopped) return;
    try {
      if (!initialized) {
        initialized = true;
        if (cursor === undefined && startLedger === undefined) {
          const latest = await server.getLatestLedger();
          if (stopped) return;
          startLedger = latest.sequence;
        }
      }
      const response = await server.getEvents(pageRequest(filters, cursor, startLedger, limit));
      if (stopped) return;

      for (const raw of response.events) {
        if (stopped) return;
        if (raw.inSuccessfulContractCall === false) continue;
        const event = decodeContractEvent(raw);
        if (!event) continue;
        const handler = handlers[event.type] as ((e: PlimsollContractEvent) => void) | undefined;
        if (!handler) continue;
        try {
          handler(event);
        } catch (err) {
          options.onError?.(err);
        }
      }

      if (response.cursor && response.cursor !== cursor) {
        cursor = response.cursor;
        // Once a cursor is held, later pages use cursor mode, not the ledger range.
        startLedger = undefined;
        options.onCursor?.(cursor);
      }
    } catch (err) {
      if (!stopped) options.onError?.(err);
    }

    if (!stopped) {
      timer = setTimeout(() => {
        timer = null;
        void poll();
      }, pollIntervalMs);
    }
  }

  if (options.signal?.aborted) {
    stopped = true;
    return { unsubscribe: stop };
  }
  options.signal?.addEventListener("abort", stop, { once: true });

  void poll();

  return { unsubscribe: stop };
}
