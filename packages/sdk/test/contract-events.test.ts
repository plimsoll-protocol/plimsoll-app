import { Address, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeContractEvent,
  fetchContractEvents,
  subscribeContractEvents,
  type ContractEventsRpc,
  type PlimsollContractEvent,
  type ReservePostedContractEvent,
  type SupplyPostedContractEvent,
} from "../src/index";
import { TESTNET } from "../src/networks";
import { Role, Tier } from "../src/types";

const SAC = TESTNET.assets.PUSD!.sac;
const REPORTER = "GBIE3ANCRVCBWETUZXWYKRMP27LQVJHX757XXAQUT3LYHVTNFPPPXEY4";
const LEDGER = TESTNET.coverageLedgerId;
const REGISTRY = TESTNET.reporterRegistryId;

const sym = (s: string) => nativeToScVal(s, { type: "symbol" });
const addr = (a: string) => new Address(a).toScVal();

function event(
  contractId: string,
  topics: xdr.ScVal[],
  value: xdr.ScVal,
  overrides: Partial<rpc.Api.EventResponse> = {},
): rpc.Api.EventResponse {
  return {
    id: "0001",
    type: "contract",
    contractId: contractId as never,
    ledger: 100,
    ledgerClosedAt: "2026-12-21T00:00:00Z",
    transactionIndex: 0,
    operationIndex: 0,
    inSuccessfulContractCall: true,
    txHash: "abc123",
    topic: topics,
    value,
    ...overrides,
  } as rpc.Api.EventResponse;
}

const map = (fields: Record<string, unknown>) => nativeToScVal(fields, { type: "map" as never });

describe("decodeContractEvent", () => {
  it("decodes supply_posted", () => {
    const decoded = decodeContractEvent(
      event(
        LEDGER,
        [sym("supply_posted"), addr(SAC)],
        map({
          amount: 10_000_000_000n,
          ledger: 5034657,
          breakdown_hash: Buffer.alloc(32, 1),
          poster: REPORTER,
        }),
      ),
    );
    expect(decoded).toMatchObject({
      type: "supply_posted",
      contractId: LEDGER,
      sac: SAC,
      amount: 10_000_000_000n,
      supplyLedger: 5034657,
      breakdownHash: "01".repeat(32),
      poster: REPORTER,
      ledger: 100,
      txHash: "abc123",
    });
  });

  it("decodes reserve_posted with tier from the topic", () => {
    const decoded = decodeContractEvent(
      event(
        LEDGER,
        [sym("reserve_posted"), addr(SAC), nativeToScVal(2, { type: "u32" })],
        map({
          amount: 10_200_000_000n,
          as_of: 1_791_158_400n,
          reporter: REPORTER,
          doc_hash: Buffer.alloc(32, 2),
          doc_uri: "https://example.com/reserves.pdf",
        }),
      ),
    ) as ReservePostedContractEvent;
    expect(decoded.type).toBe("reserve_posted");
    expect(decoded.tier).toBe(Tier.IssuerSigned);
    expect(decoded.amount).toBe(10_200_000_000n);
    expect(decoded.asOf).toBe(1_791_158_400);
    expect(decoded.docHash).toBe("02".repeat(32));
    expect(decoded.docUri).toBe("https://example.com/reserves.pdf");
  });

  it("decodes asset_listed", () => {
    const decoded = decodeContractEvent(
      event(LEDGER, [sym("asset_listed"), addr(SAC)], map({ code: "PUSD", issuer: REPORTER })),
    );
    expect(decoded).toMatchObject({
      type: "asset_listed",
      sac: SAC,
      code: "PUSD",
      issuer: REPORTER,
    });
  });

  it("decodes admin_transferred", () => {
    const decoded = decodeContractEvent(
      event(REGISTRY, [sym("admin_transferred"), addr(REPORTER)], xdr.ScVal.scvVoid()),
    );
    expect(decoded).toMatchObject({
      type: "admin_transferred",
      contractId: REGISTRY,
      newAdmin: REPORTER,
    });
  });

  it("decodes reporter_set and reporter_revoked", () => {
    const set = decodeContractEvent(
      event(
        REGISTRY,
        [sym("reporter_set"), addr(REPORTER)],
        map({ role: Role.Auditor, name: "Acme Audit LLP" }),
      ),
    );
    expect(set).toMatchObject({
      type: "reporter_set",
      reporter: REPORTER,
      role: Role.Auditor,
      name: "Acme Audit LLP",
    });

    const revoked = decodeContractEvent(
      event(REGISTRY, [sym("reporter_revoked"), addr(REPORTER)], xdr.ScVal.scvVoid()),
    );
    expect(revoked).toMatchObject({
      type: "reporter_revoked",
      reporter: REPORTER,
    });
  });

  it("returns null for unknown events and malformed data", () => {
    expect(
      decodeContractEvent(event(LEDGER, [sym("future_event"), addr(SAC)], xdr.ScVal.scvVoid())),
    ).toBeNull();
    expect(
      decodeContractEvent(event(LEDGER, [sym("supply_posted"), addr(SAC)], map({}))),
    ).toBeNull();
  });
});

describe("fetchContractEvents", () => {
  it("requests configured contracts and decodes a page", async () => {
    const getEvents = vi.fn(async (req: rpc.Api.GetEventsRequest) => {
      expect(req.filters).toEqual([{ type: "contract", contractIds: [LEDGER, REGISTRY] }]);
      expect("cursor" in req && req.cursor).toBe("cursor-1");
      return {
        events: [
          event(
            LEDGER,
            [sym("supply_posted"), addr(SAC)],
            map({
              amount: 100n,
              ledger: 5,
              breakdown_hash: Buffer.alloc(32, 3),
              poster: REPORTER,
            }),
          ),
        ],
        cursor: "cursor-2",
        latestLedger: 101,
      } as unknown as rpc.Api.GetEventsResponse;
    });
    const server: ContractEventsRpc = {
      getEvents,
      getLatestLedger: vi.fn(),
    };
    const page = await fetchContractEvents({ server, cursor: "cursor-1" });
    expect(page.events).toHaveLength(1);
    expect(page.events[0]?.type).toBe("supply_posted");
    expect(page.cursor).toBe("cursor-2");
    expect(getEvents).toHaveBeenCalledOnce();
  });
});

describe("subscribeContractEvents", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("dispatches events to the matching typed handler and advances the cursor", async () => {
    const supply = event(
      LEDGER,
      [sym("supply_posted"), addr(SAC)],
      map({
        amount: 100n,
        ledger: 5,
        breakdown_hash: Buffer.alloc(32, 3),
        poster: REPORTER,
      }),
    );
    const getEvents = vi
      .fn<ContractEventsRpc["getEvents"]>()
      .mockResolvedValueOnce({
        events: [supply],
        cursor: "cursor-1",
        latestLedger: 100,
      } as unknown as rpc.Api.GetEventsResponse)
      .mockResolvedValue({
        events: [],
        cursor: "cursor-1",
        latestLedger: 101,
      } as unknown as rpc.Api.GetEventsResponse);
    const getLatestLedger = vi.fn(async () => ({ sequence: 99 }));
    const server: ContractEventsRpc = { getEvents, getLatestLedger };
    const received: PlimsollContractEvent[] = [];
    const cursors: string[] = [];

    const sub = subscribeContractEvents(
      {
        supply_posted: (e: SupplyPostedContractEvent) => received.push(e),
        reserve_posted: () => {
          throw new Error("should not be called");
        },
      },
      { server, onCursor: (c) => cursors.push(c), pollIntervalMs: 1_000 },
    );

    await vi.advanceTimersByTimeAsync(0);
    expect(getLatestLedger).toHaveBeenCalledOnce();
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ type: "supply_posted", amount: 100n, sac: SAC });
    expect(cursors).toEqual(["cursor-1"]);
    expect(getEvents.mock.calls[0]?.[0]).toMatchObject({ startLedger: 99 });

    await vi.advanceTimersByTimeAsync(1_000);
    expect(getEvents).toHaveBeenCalledTimes(2);
    expect(getEvents.mock.calls[1]?.[0]).toMatchObject({ cursor: "cursor-1" });

    sub.unsubscribe();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(getEvents).toHaveBeenCalledTimes(2);
  });

  it("continues polling after an RPC error and reports it through onError", async () => {
    const getEvents = vi
      .fn<ContractEventsRpc["getEvents"]>()
      .mockRejectedValueOnce(new Error("rpc down"))
      .mockResolvedValue({
        events: [],
        cursor: "c2",
        latestLedger: 101,
      } as unknown as rpc.Api.GetEventsResponse);
    const onError = vi.fn();
    const server: ContractEventsRpc = { getEvents, getLatestLedger: vi.fn() };

    const sub = subscribeContractEvents({}, { server, cursor: "c1", onError, pollIntervalMs: 500 });
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(500);
    expect(getEvents).toHaveBeenCalledTimes(2);
    sub.unsubscribe();
  });

  it("rejects using cursor and startLedger together", () => {
    expect(() =>
      subscribeContractEvents(
        {},
        {
          cursor: "c1",
          startLedger: 5,
          server: { getEvents: vi.fn(), getLatestLedger: vi.fn() },
        },
      ),
    ).toThrow(RangeError);
  });

  it("stops when the signal aborts and when already aborted", () => {
    const getEvents = vi.fn(async () => ({
      events: [],
      cursor: "c1",
      latestLedger: 100,
    })) as unknown as ContractEventsRpc["getEvents"];
    const server: ContractEventsRpc = { getEvents, getLatestLedger: vi.fn() };

    const ctl = new AbortController();
    const sub = subscribeContractEvents({}, { server, cursor: "c1", signal: ctl.signal });
    ctl.abort();
    sub.unsubscribe();

    const factory = vi.fn();
    const aborted = AbortSignal.abort();
    subscribeContractEvents(
      {},
      { server: { getEvents: factory, getLatestLedger: factory }, signal: aborted },
    );
    expect(factory).not.toHaveBeenCalled();
  });
});
