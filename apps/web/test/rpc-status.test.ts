import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Footer, RpcStatusIndicator } from "../components/SiteChrome";
import { config } from "../lib/config";
import { loadRpcStatus, rpcStatusLabel, type RpcStatus } from "../lib/rpc-status";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const healthy = (latestLedger = 5_034_657) =>
  json({
    jsonrpc: "2.0",
    id: 1,
    result: { status: "healthy", latestLedger, oldestLedger: 1, ledgerCloseTime: 5 },
  });

describe("loadRpcStatus", () => {
  it("probes getHealth on the configured RPC URL and reports the latest ledger", async () => {
    const fetchFn = vi.fn(async () => healthy());
    const status = await loadRpcStatus(fetchFn as unknown as typeof fetch);
    expect(status).toEqual({ state: "connected", latestLedger: 5_034_657 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(config.network.rpcUrl);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({ method: "getHealth" });
  });

  it("is connected without a ledger number when the reply omits it", async () => {
    const fetchFn = vi.fn(async () => json({ result: { status: "healthy" } }));
    await expect(loadRpcStatus(fetchFn as unknown as typeof fetch)).resolves.toEqual({
      state: "connected",
      latestLedger: undefined,
    });
  });

  it.each([
    ["an unhealthy status", async () => json({ result: { status: "unhealthy" } })],
    ["a JSON-RPC error", async () => json({ error: { code: -32601, message: "nope" } })],
    ["an HTTP error", async () => json({ error: "bad gateway" }, 502)],
    [
      "a network failure",
      async () => {
        throw new Error("Network offline");
      },
    ],
    [
      "a malformed body",
      async () => new Response("not json", { headers: { "Content-Type": "application/json" } }),
    ],
  ])("reports unreachable on %s", async (_label, impl) => {
    const fetchFn = vi.fn(impl);
    await expect(loadRpcStatus(fetchFn as unknown as typeof fetch)).resolves.toEqual({
      state: "unreachable",
    });
  });

  it("reports unreachable when the probe times out", async () => {
    const fetchFn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    await expect(
      loadRpcStatus(fetchFn as unknown as typeof fetch, "https://rpc.example.com", 10),
    ).resolves.toEqual({ state: "unreachable" });
  });
});

describe("rpcStatusLabel", () => {
  it("names the network and state in text for every state", () => {
    expect(rpcStatusLabel({ state: "checking" }, "testnet")).toBe(
      "Stellar RPC (testnet): checking…",
    );
    expect(rpcStatusLabel({ state: "connected", latestLedger: 5_034_657 }, "testnet")).toBe(
      "Stellar RPC (testnet): connected · ledger 5,034,657",
    );
    expect(rpcStatusLabel({ state: "connected" }, "mainnet")).toBe(
      "Stellar RPC (mainnet): connected",
    );
    expect(rpcStatusLabel({ state: "unreachable" }, "testnet")).toBe(
      "Stellar RPC (testnet): unreachable",
    );
  });
});

describe("Footer RPC status indicator", () => {
  it.each([
    [{ state: "checking" } as RpcStatus, "checking", "status-dot-lagging", "checking…"],
    [
      { state: "connected", latestLedger: 42 } as RpcStatus,
      "connected",
      "status-dot-ok",
      "connected · ledger 42",
    ],
    [{ state: "unreachable" } as RpcStatus, "unreachable", "status-dot-unreachable", "unreachable"],
  ])("renders the %s state accessibly in the footer", (status, state, dot, label) => {
    const html = renderToStaticMarkup(createElement(Footer, { rpcStatus: status }));
    expect(html).toContain('data-testid="rpc-status"');
    expect(html).toContain(`data-status="${state}"`);
    expect(html).toContain(dot);
    expect(html).toContain(label);
    expect(html).toContain('role="status"');
  });

  it("renders checking before the first probe answers, without fetching during render", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const html = renderToStaticMarkup(createElement(RpcStatusIndicator, {}));
    expect(html).toContain('data-status="checking"');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
