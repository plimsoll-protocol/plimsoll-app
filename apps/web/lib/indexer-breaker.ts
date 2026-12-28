/**
 * A fetch that stops calling an unreachable indexer for a while.
 *
 * Every indexer read already falls back to the chain when it fails, but each
 * failure first waits out the request timeout. A page that makes several
 * indexer reads against a host that is down therefore spent several timeouts
 * before showing anything, although the first failure had already said the
 * answer would come from the chain. After a network-level failure (no
 * response at all, or a timeout), this fetch rejects immediately for
 * `cooldownMs`, so the remaining reads go straight to the fallback. Any HTTP
 * response, even an error status, proves the host is up and closes it again.
 */
export class IndexerUnavailableError extends TypeError {
  constructor(readonly retryAt: number) {
    super("Indexer unreachable recently; reading from chain");
    this.name = "IndexerUnavailableError";
  }
}

export interface BreakerOptions {
  cooldownMs: number;
  now?: () => number;
}

export function withCircuitBreaker(inner: typeof fetch, opts: BreakerOptions): typeof fetch {
  const now = opts.now ?? Date.now;
  let openUntil = 0;
  return async (input, init) => {
    if (now() < openUntil) throw new IndexerUnavailableError(openUntil);
    try {
      const res = await inner(input, init);
      openUntil = 0;
      return res;
    } catch (err) {
      // A caller that cancelled its own request says nothing about the host.
      if (!init?.signal?.aborted || isTimeout(err)) openUntil = now() + opts.cooldownMs;
      throw err;
    }
  };
}

function isTimeout(err: unknown): boolean {
  return err instanceof DOMException && err.name === "TimeoutError";
}
