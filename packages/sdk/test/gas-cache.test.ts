import { nativeToScVal, rpc } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GasEstimateCache,
  PlimsollContracts,
  TESTNET,
  clearFeeEstimateCache,
  estimateFee,
} from "../src/index";

const config = { ...TESTNET, rpcUrl: "http://127.0.0.1:9" };
const sac = TESTNET.assets.PUSD!.sac;

type Sim = rpc.Api.SimulateTransactionResponse;

const sim = (fee: string): Sim =>
  ({
    _parsed: true,
    id: "1",
    latestLedger: 100,
    events: [],
    transactionData: {},
    minResourceFee: fee,
  }) as unknown as Sim;

const simError = (error: string): Sim =>
  ({ _parsed: true, id: "1", latestLedger: 100, events: [], error }) as unknown as Sim;

afterEach(() => {
  vi.restoreAllMocks();
  clearFeeEstimateCache();
});

describe("GasEstimateCache", () => {
  it("caches estimates until the TTL expires", async () => {
    let now = 1_000;
    const cache = new GasEstimateCache({ ttlMs: 500, now: () => now });
    const estimate = vi.fn().mockResolvedValueOnce(100).mockResolvedValueOnce(200);

    await expect(cache.getOrSet("key", estimate)).resolves.toBe(100);
    await expect(cache.getOrSet("key", estimate)).resolves.toBe(100);
    expect(estimate).toHaveBeenCalledOnce();

    now += 501;
    await expect(cache.getOrSet("key", estimate)).resolves.toBe(200);
    expect(estimate).toHaveBeenCalledTimes(2);
  });

  it("shares one in-flight simulation between concurrent callers", async () => {
    const cache = new GasEstimateCache();
    let resolve!: (fee: number) => void;
    const pendingFee = new Promise<number>((res) => {
      resolve = res;
    });
    const estimate = vi.fn(() => pendingFee);

    const pending = Promise.all([
      cache.getOrSet("key", estimate),
      cache.getOrSet("key", estimate),
      cache.getOrSet("key", estimate),
    ]);
    expect(estimate).toHaveBeenCalledOnce();
    resolve(420);
    await expect(pending).resolves.toEqual([420, 420, 420]);
    expect(cache.get("key")).toBe(420);
  });

  it("does not cache failed simulations", async () => {
    const cache = new GasEstimateCache();
    const estimate = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(300);

    await expect(cache.getOrSet("key", estimate)).resolves.toBeNull();
    await expect(cache.getOrSet("key", estimate)).resolves.toBe(300);
    expect(estimate).toHaveBeenCalledTimes(2);
  });

  it("evicts the least recently used entry when full", () => {
    const cache = new GasEstimateCache({ maxEntries: 2 });
    cache.set("a", 1);
    cache.set("b", 2);
    // Reading "a" makes "b" the least recently used entry.
    expect(cache.get("a")).toBe(1);
    cache.set("c", 3);

    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
    expect(cache.size).toBe(2);
  });

  it("supports delete and clear", () => {
    const cache = new GasEstimateCache();
    cache.set("a", 1);
    cache.set("b", 2);
    cache.delete("a");
    expect(cache.get("a")).toBeUndefined();
    cache.clear();
    expect(cache.get("b")).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});

describe("estimateFee caching", () => {
  it("simulates an identical operation once per client", async () => {
    const client = new PlimsollContracts(config);
    const simulate = vi.spyOn(client.server, "simulateTransaction").mockResolvedValue(sim("150"));
    const op = client.ledger.call("get_asset", nativeToScVal(sac, { type: "address" }));

    await expect(client.estimateFee(op)).resolves.toBe(150);
    await expect(client.estimateFee(op)).resolves.toBe(150);
    expect(simulate).toHaveBeenCalledOnce();

    client.feeCache.clear();
    await expect(client.estimateFee(op)).resolves.toBe(150);
    expect(simulate).toHaveBeenCalledTimes(2);
  });

  it("uses separate cache entries for different operations", async () => {
    const client = new PlimsollContracts(config);
    const simulate = vi
      .spyOn(client.server, "simulateTransaction")
      .mockResolvedValueOnce(sim("100"))
      .mockResolvedValueOnce(sim("200"));
    const opA = client.ledger.call("get_asset", nativeToScVal(sac, { type: "address" }));
    const opB = client.ledger.call("get_supply", nativeToScVal(sac, { type: "address" }));

    await expect(client.estimateFee(opA)).resolves.toBe(100);
    await expect(client.estimateFee(opB)).resolves.toBe(200);
    expect(simulate).toHaveBeenCalledTimes(2);
  });

  it("does not cache a failed simulation", async () => {
    const client = new PlimsollContracts(config);
    const simulate = vi
      .spyOn(client.server, "simulateTransaction")
      .mockResolvedValueOnce(simError("Simulation failed"))
      .mockResolvedValueOnce(sim("175"));
    const op = client.ledger.call("get_asset", nativeToScVal(sac, { type: "address" }));

    await expect(client.estimateFee(op)).resolves.toBe(0);
    await expect(client.estimateFee(op)).resolves.toBe(175);
    expect(simulate).toHaveBeenCalledTimes(2);
  });

  it("lets the top-level function take an explicit cache or disable caching", async () => {
    const server = new rpc.Server("http://127.0.0.1:9", { allowHttp: true });
    const simulate = vi.spyOn(server, "simulateTransaction").mockResolvedValue(sim("250"));
    const client = new PlimsollContracts(config);
    const op = client.ledger.call("get_asset", nativeToScVal(sac, { type: "address" }));
    const cache = new GasEstimateCache();

    await expect(estimateFee(op, server, config.networkPassphrase, { cache })).resolves.toBe(250);
    await expect(estimateFee(op, server, config.networkPassphrase, { cache })).resolves.toBe(250);
    expect(simulate).toHaveBeenCalledOnce();

    const uncached = await estimateFee(op, server, config.networkPassphrase, { cache: false });
    expect(uncached).toBe(250);
    expect(simulate).toHaveBeenCalledTimes(2);
  });
});
