import { config } from "./config";

/**
 * Connection state of the configured Stellar RPC endpoint, for the footer
 * indicator. `checking` is only the state before the first probe answers.
 */
export type RpcStatus =
  { state: "checking" } | { state: "connected"; latestLedger?: number } | { state: "unreachable" };

/** How often the footer re-probes the RPC endpoint. */
export const RPC_POLL_MS = 30_000;

/** A probe that takes longer than this counts as unreachable. */
export const RPC_TIMEOUT_MS = 5_000;

interface GetHealthResult {
  status?: unknown;
  latestLedger?: unknown;
}

/**
 * Probes the RPC endpoint with the JSON-RPC `getHealth` method. Never throws:
 * a network failure, a timeout, an HTTP error, a JSON-RPC error or a reply
 * that is not `healthy` all resolve to `unreachable`, so the footer can show
 * the state instead of breaking the page.
 */
export async function loadRpcStatus(
  fetchFn: typeof fetch = fetch,
  rpcUrl: string = config.network.rpcUrl,
  timeoutMs: number = RPC_TIMEOUT_MS,
): Promise<RpcStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
      signal: controller.signal,
    });
    if (!res.ok) return { state: "unreachable" };
    const body = (await res.json()) as { result?: GetHealthResult; error?: unknown };
    if (body.error || body.result?.status !== "healthy") return { state: "unreachable" };
    const latestLedger =
      typeof body.result.latestLedger === "number" ? body.result.latestLedger : undefined;
    return { state: "connected", latestLedger };
  } catch {
    return { state: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

/** Footer label for a status; text, not colour alone, carries the state. */
export function rpcStatusLabel(status: RpcStatus, networkName: string): string {
  switch (status.state) {
    case "checking":
      return `Stellar RPC (${networkName}): checking…`;
    case "connected":
      return status.latestLedger === undefined
        ? `Stellar RPC (${networkName}): connected`
        : `Stellar RPC (${networkName}): connected · ledger ${status.latestLedger.toLocaleString("en-US")}`;
    case "unreachable":
      return `Stellar RPC (${networkName}): unreachable`;
  }
}
